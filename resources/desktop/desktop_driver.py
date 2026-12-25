"""The driver of `desktop.screen`: the only code that captures or sends input (ADR 0010).

It runs inside the dedicated container as its main program, on a virtual display that
exists only there. `serve` starts the display and takes exactly one connection; `connect`
is what `docker exec` runs to relay the extension's stdio to it.

It repeats the extension's hard denials on its own. When it cannot read what is on the
screen it refuses the action and blanks the window: not knowing is treated as a denial.
It ends, and the container with it, when the connection closes or falls silent.
"""

import base64
import hashlib
import io
import json
import os
import queue
import socket
import subprocess
import sys
import threading
import time
import unicodedata

HERE = "/opt/clawai"
SOCKET_PATH = "/run/clawai/driver.sock"
APP_START = "/opt/clawai/app/start"
DISPLAY = ":99"
MAX_LINE = 65536
MAX_NODES = 3000
WALK_SECONDS = 3.0
TYPE_CHUNK = 20
BANNER_HEIGHT = 20
COORDINATE_LIMIT = 100000

with open(os.path.join(HERE, "desktop-rules.json"), encoding="utf-8") as handle:
    RULES = json.load(handle)

WIDTH = RULES["display"]["width"]
HEIGHT = RULES["display"]["height"]
WORDS = RULES["words"]


class Refusal(Exception):
    """A refusal by code. The content that caused it is never part of it."""

    def __init__(self, code):
        super().__init__(code)
        self.code = code


# --- text ---------------------------------------------------------------------------


def fold(text):
    kept = [c for c in unicodedata.normalize("NFKC", text) if unicodedata.category(c) not in ("Cf", "Cc", "Cn")]
    return "".join(kept).lower()


def limited(value):
    """A GTK scroll bar that is hidden reports -2147483648; the extension accepts +-100000."""
    return max(-COORDINATE_LIMIT, min(COORDINATE_LIMIT, value))


def is_word_character(character):
    return unicodedata.category(character)[0] in "LMN"


def is_unspaced(word):
    return any(
        "\u0e00" <= c <= "\u0e7f" or "\u3040" <= c <= "\u30ff" or "\u3400" <= c <= "\u9fff" for c in word
    )


def contains_word(folded, word):
    wanted = fold(word)
    if is_unspaced(wanted):
        return wanted in folded
    at = folded.find(wanted)
    while at >= 0:
        end = at + len(wanted)
        before = at > 0 and is_word_character(folded[at - 1])
        after = end < len(folded) and is_word_character(folded[end])
        if not before and not after:
            return True
        at = folded.find(wanted, at + 1)
    return False


def mentions(text, group):
    folded = fold(text.replace("\n", " "))
    return any(contains_word(folded, word) for word in WORDS[group])


# --- the desktop --------------------------------------------------------------------


class Desktop:
    """Reads and drives the virtual display. Used from one thread only."""

    def __init__(self):
        import gi

        gi.require_version("Atspi", "2.0")
        from gi.repository import Atspi
        from Xlib import X, display

        self.atspi = Atspi
        self.x = X
        self.allow_terminals = False
        Atspi.init()
        Atspi.set_timeout(800, 2000)
        self.display = display.Display(DISPLAY)
        self.root = self.display.screen().root

    # windows

    def windows(self):
        """Every managed window of this user's own processes, bottom first.

        A window of another user, or one that does not say which process owns it, is not the
        app under test: it is left out, so it is never listed, read, shown or clicked (case 31).
        """
        atom = self.display.intern_atom("_NET_CLIENT_LIST_STACKING")
        listed = self.root.get_full_property(atom, self.x.AnyPropertyType)
        found = []
        for window_id in list(listed.value) if listed is not None else []:
            try:
                window = self.window(int(window_id))
                if window["pid"] and os.stat("/proc/%d" % window["pid"]).st_uid == os.getuid():
                    found.append(window)
            except Exception:  # a window or a process that closed while it was being read
                continue
        return found[-50:]

    def window(self, window_id):
        window = self.display.create_resource_object("window", window_id)
        geometry = window.get_geometry()
        place = self.root.translate_coords(window, 0, 0)
        name = window.get_full_property(self.display.intern_atom("_NET_WM_NAME"), self.x.AnyPropertyType)
        title = name.value if name is not None else (window.get_wm_name() or "")
        if isinstance(title, bytes):
            title = title.decode("utf-8", "replace")
        pid = window.get_full_property(self.display.intern_atom("_NET_WM_PID"), self.x.AnyPropertyType)
        app_class = window.get_wm_class()
        return {
            "id": "w%d" % window_id,
            "xid": window_id,
            "pid": int(pid.value[0]) if pid is not None and len(pid.value) else 0,
            "app": str(app_class[1])[:500] if app_class else "",
            "title": str(title)[:2000],
            "x": place.x,
            "y": place.y,
            "w": geometry.width,
            "h": geometry.height,
        }

    def active_window(self):
        atom = self.display.intern_atom("_NET_ACTIVE_WINDOW")
        value = self.root.get_full_property(atom, self.x.AnyPropertyType)
        active = int(value.value[0]) if value is not None and len(value.value) else 0
        return next((w for w in self.windows() if w["xid"] == active), None)

    def window_denial(self, window):
        text = window["app"] + "\n" + window["title"]
        for group, code in (
            ("captcha", "CAPTCHA"),
            ("security", "SECURITY_PROMPT"),
            ("payment", "PAYMENT_TARGET"),
            ("system", "SYSTEM_WINDOW"),
        ):
            if mentions(text, group):
                return code
        if not self.allow_terminals and mentions(text, "terminal"):
            return "TERMINAL_WINDOW"
        return None

    # accessibility

    def top_levels(self, window):
        """The accessible frames of the window's process, or an empty list."""
        if window["pid"] == 0:
            return []
        desktop = self.atspi.get_desktop(0)
        for index in range(min(desktop.get_child_count(), 200)):
            app = desktop.get_child_at_index(index)
            if app is None or app.get_process_id() != window["pid"]:
                continue
            children = [app.get_child_at_index(i) for i in range(min(app.get_child_count(), 100))]
            return [child for child in children if child is not None]
        return []

    def frame_of(self, window):
        frames = self.top_levels(window)
        named = [frame for frame in frames if (frame.get_name() or "") == window["title"]]
        if len(named) == 1:
            return named[0]
        return frames[0] if len(frames) == 1 else None

    def describe(self, node):
        states = node.get_state_set()
        has = lambda state: bool(states.contains(state))  # noqa: E731
        kinds = self.atspi.StateType
        name = node.get_name() or ""
        for relation in node.get_relation_set() or []:
            if relation.get_relation_type() == self.atspi.RelationType.LABELLED_BY:
                for index in range(min(relation.get_n_targets(), 3)):
                    name = (name + " " + (relation.get_target(index).get_name() or "")).strip()
        described = (name + " " + (node.get_description() or "")).strip()
        role = node.get_role_name() or ""
        editable = has(kinds.EDITABLE)
        secure = fold(role) in RULES["secureRoles"] or (
            editable and (mentions(described, "secret") or mentions(described, "payment"))
        )
        component = node.get_component_iface()
        box = component.get_extents(self.atspi.CoordType.SCREEN) if component is not None else None
        return {
            "role": role[:200],
            "name": name[:2000],
            "x": limited(box.x) if box else 0,
            "y": limited(box.y) if box else 0,
            "w": max(0, limited(box.width)) if box else 0,
            "h": max(0, limited(box.height)) if box else 0,
            "editable": editable,
            "secure": secure,
            "focused": has(kinds.FOCUSED),
            "showing": has(kinds.SHOWING),
            "state": [
                word
                for word, state in (
                    ("focused", kinds.FOCUSED),
                    ("enabled", kinds.ENABLED),
                    ("checked", kinds.CHECKED),
                    ("selected", kinds.SELECTED),
                    ("expanded", kinds.EXPANDED),
                    ("editable", kinds.EDITABLE),
                )
                if has(state)
            ],
        }

    def walk(self, start, max_nodes=MAX_NODES, max_depth=60):
        """Nodes in document order with their depth, and whether that was all of them."""
        deadline = time.monotonic() + WALK_SECONDS
        stack = [(start, 0)]
        found = []
        complete = True
        while stack:
            if len(found) >= max_nodes or time.monotonic() > deadline:
                return found, False
            node, depth = stack.pop()
            info = self.describe(node)
            info["depth"] = depth
            found.append(info)
            count = node.get_child_count()
            if depth >= max_depth or count > max_nodes:
                complete = complete and count == 0
                continue
            children = [node.get_child_at_index(i) for i in range(count)]
            stack.extend((child, depth + 1) for child in reversed(children) if child is not None)
        return found, complete

    def nodes_of(self, window):
        """Every node of the window's process, or None when they cannot all be read."""
        nodes = []
        try:
            for frame in self.top_levels(window):
                found, complete = self.walk(frame)
                if not complete:
                    return None
                nodes.extend(found)
        except Exception:  # an app that hangs or exits while it is being read
            return None
        return nodes or None

    # targets

    def target(self, point):
        """What is under a point, or what holds the keyboard when there is no point."""
        if point is None:
            window = self.active_window()
            matches = lambda node: node["focused"]  # noqa: E731
        else:
            x, y = point["x"], point["y"]
            inside = lambda box: box["x"] <= x < box["x"] + box["w"] and box["y"] <= y < box["y"] + box["h"]  # noqa: E731
            window = next((w for w in reversed(self.windows()) if inside(w)), None)
            matches = inside
        empty = {"role": "", "name": "", "secure": False, "editable": False}
        if window is None:
            return {"known": False, "windowId": "", "app": "", "title": "", **empty}
        nodes = self.nodes_of(window) or []
        hits = [node for node in nodes if node["showing"] and matches(node)]
        base = {"windowId": window["id"], "app": window["app"], "title": window["title"]}
        if not hits:
            return {"known": False, **base, **empty}
        # The deepest wins; a password field anywhere under the point makes the point secure.
        hit = max(enumerate(hits), key=lambda item: (item[1]["depth"], item[0]))[1]
        return {
            "known": True,
            **base,
            "role": hit["role"],
            "name": hit["name"],
            "secure": any(node["secure"] for node in hits),
            "editable": hit["editable"],
        }

    def checked_target(self, point, expected, typing):
        """The target again, right before acting: still the approved one and still allowed."""
        target = self.target(point)
        for key in ("windowId", "role", "name"):
            if target[key] != expected[key]:
                raise Refusal("TARGET_CHANGED")
        denial = self.window_denial(target)
        if denial is not None:
            raise Refusal(denial)
        if not target["known"]:
            raise Refusal("TARGET_UNKNOWN")
        if mentions(target["name"], "captcha"):
            raise Refusal("CAPTCHA")
        if target["secure"]:
            raise Refusal("SECRET_FIELD")
        if typing and not target["editable"]:
            raise Refusal("TARGET_NOT_EDITABLE")

    # pictures

    def capture(self):
        from PIL import Image

        raw = self.root.get_image(0, 0, WIDTH, HEIGHT, self.x.ZPixmap, 0xFFFFFFFF)
        return Image.frombytes("RGB", (WIDTH, HEIGHT), raw.data, "raw", "BGRX")

    def survey(self):
        """Per window id: its box, whether it may be shown, and the boxes to blank in it."""
        seen = []
        for window in self.windows():
            nodes = None if self.window_denial(window) else self.nodes_of(window)
            secret = [node for node in nodes or [] if node["secure"]]
            seen.append((window, nodes is not None, secret))
        return seen

    def screenshot(self, region, max_edge):
        from PIL import Image, ImageDraw

        before = self.survey()
        shot = self.capture()
        after = self.survey()
        if [w["id"] for w, _, _ in before] != [w["id"] for w, _, _ in after]:
            raise Refusal("TARGET_CHANGED")
        # Starts black: only a window that was read completely is copied in.
        picture = Image.new("RGB", (WIDTH, HEIGHT))
        draw = ImageDraw.Draw(picture)
        blanked_windows = 0
        secrets = []
        for (window, shown, first), (later, still_shown, second) in zip(before, after):
            box = self.clip(window)
            same_place = all(window[key] == later[key] for key in ("x", "y", "w", "h"))
            if box is None:
                continue
            if shown and still_shown and same_place:
                picture.paste(shot.crop(box), box[:2])
                secrets.extend(first + second)
            else:
                blanked_windows += 1
                draw.rectangle((box[0], box[1], box[2] - 1, box[3] - 1), fill=(0, 0, 0))
        boxes = [box for box in map(self.clip, secrets) if box is not None]
        for box in boxes:
            draw.rectangle((box[0], box[1], box[2] - 1, box[3] - 1), fill=(0, 0, 0))
        draw.rectangle((0, 0, WIDTH, BANNER_HEIGHT - 1), fill=(176, 0, 32))
        draw.text((8, 4), "ClawAI desktop control - isolated container", fill=(255, 255, 255))
        if region is not None:
            picture = picture.crop(
                (region["x"], region["y"], region["x"] + region["w"], region["y"] + region["h"])
            )
        data, size = self.encode(picture, max_edge)
        return {
            "png": base64.b64encode(data).decode("ascii"),
            "sha256": hashlib.sha256(data).hexdigest(),
            "width": size[0],
            "height": size[1],
            "redacted": True,
            "blankedRegions": len(boxes),
            "blankedWindows": blanked_windows,
        }

    @staticmethod
    def clip(box):
        left, top = max(0, box["x"]), max(0, box["y"])
        right, bottom = min(WIDTH, box["x"] + box["w"]), min(HEIGHT, box["y"] + box["h"])
        return (left, top, right, bottom) if right > left and bottom > top else None

    @staticmethod
    def encode(picture, max_edge):
        edge = min(max_edge, max(picture.size))
        while True:
            smaller = picture.copy()
            smaller.thumbnail((edge, edge))
            output = io.BytesIO()
            smaller.save(output, format="PNG", optimize=True)
            if output.tell() <= RULES["maximumImageBytes"]:
                return output.getvalue(), smaller.size
            edge = edge * 3 // 4

    # input

    @staticmethod
    def xdotool(*arguments, text=None):
        subprocess.run(
            ["/usr/bin/xdotool", *arguments],
            input=text,
            text=True,
            check=True,
            timeout=10,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

    @staticmethod
    def place(point):
        x, y = point["x"], point["y"]
        if type(x) is not int or type(y) is not int or not (0 <= x < WIDTH and 0 <= y < HEIGHT):
            raise Refusal("DRIVER_REFUSED")
        return str(x), str(y)

    def pointer(self, name, arguments):
        points = arguments["points"]
        for point, expected in zip(points, arguments["expect"], strict=True):
            self.place(point)
            self.checked_target(point, expected, False)
        start = self.place(points[0])
        if name == "move":
            self.xdotool("mousemove", *start)
        elif name == "click":
            button = {"left": "1", "middle": "2", "right": "3"}[arguments["button"]]
            count = str(max(1, min(2, int(arguments["count"]))))
            self.xdotool("mousemove", *start, "click", "--repeat", count, "--delay", "80", button)
        elif name == "drag":
            end = self.place(points[1])
            self.xdotool(
                "mousemove", *start, "mousedown", "1", "sleep", "0.1", "mousemove", *end, "sleep", "0.1", "mouseup", "1"
            )
        else:
            self.xdotool("mousemove", *start)
            for amount, negative, positive in ((arguments["dy"], "4", "5"), (arguments["dx"], "6", "7")):
                notches = min(20, abs(int(amount)))
                if notches:
                    self.xdotool("click", "--repeat", str(notches), negative if amount < 0 else positive)

    def type_text(self, arguments):
        text = arguments["text"]
        if len(text) > 500 or any(unicodedata.category(c) in ("Cc", "Cf") for c in text):
            raise Refusal("DRIVER_REFUSED")
        delay = str(max(5, min(100, int(arguments["delayMs"]))))
        # Checked again for every few characters: the app may move the focus while it is typed into.
        for start in range(0, len(text), TYPE_CHUNK):
            self.checked_target(None, arguments["expect"][0], True)
            self.xdotool("type", "--delay", delay, "--file", "-", text=text[start : start + TYPE_CHUNK])

    def press(self, arguments):
        combo = RULES["keys"].get(arguments["combo"])
        if combo is None:
            raise Refusal("DRIVER_REFUSED")
        for _ in range(max(1, min(10, int(arguments["repeat"])))):
            self.checked_target(None, arguments["expect"][0], False)
            self.xdotool("key", combo)

    def listed(self, window_id):
        window = next((w for w in self.windows() if w["id"] == window_id), None)
        if window is None:
            raise Refusal("WINDOW_NOT_LISTED")
        denial = self.window_denial(window)
        if denial is not None:
            raise Refusal(denial)
        return window

    # operations

    def perform(self, name, arguments):
        if name == "probe":
            return self.target(arguments if "x" in arguments else None)
        if name == "windows":
            active = self.active_window()
            focused = active["id"] if active else ""
            keys = ("id", "app", "title", "x", "y", "w", "h")
            return {
                "windows": [{**{k: w[k] for k in keys}, "focused": w["id"] == focused} for w in self.windows()]
            }
        if name == "tree":
            return self.tree(arguments)
        if name == "screenshot":
            return self.screenshot(arguments.get("region"), max(256, min(1280, int(arguments["maxEdge"]))))
        if name in ("move", "click", "drag", "scroll"):
            self.pointer(name, arguments)
        elif name == "type":
            self.type_text(arguments)
        elif name == "key":
            self.press(arguments)
        elif name == "focus":
            self.xdotool("windowactivate", "--sync", str(self.listed(arguments["windowId"])["xid"]))
        elif name == "wait":
            time.sleep(max(100, min(10000, int(arguments["ms"]))) / 1000)
        else:
            raise Refusal("DRIVER_REFUSED")
        return {}

    def tree(self, arguments):
        frame = self.frame_of(self.listed(arguments["windowId"]))
        if frame is None:
            raise Refusal("TARGET_UNKNOWN")
        nodes, complete = self.walk(frame, min(500, int(arguments["maxNodes"])), min(8, int(arguments["maxDepth"])))
        keys = ("depth", "role", "name", "x", "y", "w", "h", "state", "secure")
        shown = [{key: node[key] for key in keys} for node in nodes]
        for node in shown:
            if node["secure"]:
                node["name"] = ""
        return {"nodes": shown, "truncated": not complete}


# --- the program --------------------------------------------------------------------


def wait_for(check, seconds):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            if check():
                return True
        except Exception:  # not up yet
            pass
        time.sleep(0.1)
    return False


def x_ready():
    from Xlib import display

    display.Display(DISPLAY).close()
    return True


def window_manager_ready():
    from Xlib import X, display

    connection = display.Display(DISPLAY)
    try:
        root = connection.screen().root
        # The client list is set when the manager has finished taking over the windows that exist:
        # a window shown before that is never managed and so never listed.
        return all(
            root.get_full_property(connection.intern_atom(name), X.AnyPropertyType) is not None
            for name in ("_NET_SUPPORTING_WM_CHECK", "_NET_CLIENT_LIST_STACKING")
        )
    finally:
        connection.close()


def start_display():
    environment = {
        "PATH": "/usr/bin:/bin",
        "HOME": "/home/desktop",
        "LANG": "C.UTF-8",
        "DISPLAY": DISPLAY,
        "XDG_RUNTIME_DIR": "/run/clawai",
        "GTK_MODULES": "gail:atk-bridge",
        "QT_ACCESSIBILITY": "1",
        "QT_LINUX_ACCESSIBILITY_ALWAYS_ON": "1",
        "ACCESSIBILITY_ENABLED": "1",
    }
    os.environ.clear()
    os.environ.update(environment)
    quiet = {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
    screen = "%dx%dx24" % (WIDTH, HEIGHT)
    subprocess.Popen(["/usr/bin/Xvfb", DISPLAY, "-screen", "0", screen, "-nolisten", "tcp"], **quiet)
    # The socket file exists before the server answers; a window manager started in between dies.
    if not wait_for(x_ready, 20):
        end()
    bus = subprocess.run(
        ["/usr/bin/dbus-daemon", "--session", "--fork", "--print-address"],
        check=True,
        capture_output=True,
        text=True,
        timeout=10,
    )
    os.environ["DBUS_SESSION_BUS_ADDRESS"] = bus.stdout.strip()
    subprocess.Popen(["/usr/libexec/at-spi-bus-launcher", "--launch-immediately"], **quiet)
    for _ in range(3):
        manager = subprocess.Popen(["/usr/bin/openbox", "--config-file", HERE + "/openbox-rc.xml"], **quiet)
        if wait_for(window_manager_ready, 10):
            return quiet
        manager.kill()
    end()  # without a window manager the app's windows are never listed: not usable


def end():
    """Ends the container at once, whatever another thread is doing."""
    os._exit(0)


def read_requests(connection, requests, last_seen, sending):
    """Its own thread, so a lost connection stops the driver in the middle of an action.

    It also answers every ping, so the extension can tell a driver that is busy from one that is frozen.
    """
    with connection.makefile("rb") as lines:
        while True:
            line = lines.readline(MAX_LINE)
            if not line.endswith(b"\n"):
                end()
            last_seen[0] = time.monotonic()
            try:
                request = json.loads(line)
                if request["op"] == "ping":
                    send(connection, sending, {"id": 0, "ok": True, "result": {}})
                else:
                    requests.put(request)
            except (KeyError, OSError, TypeError, ValueError):
                end()


def send(connection, sending, reply):
    """One whole line at a time: the reader thread and the desktop thread both answer."""
    with sending:
        connection.sendall(json.dumps(reply).encode("ascii") + b"\n")


def watch_heartbeat(last_seen):
    while time.monotonic() - last_seen[0] < RULES["heartbeatTimeoutMs"] / 1000:
        time.sleep(0.25)
    end()


def serve():
    quiet = start_display()
    listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    listener.bind(SOCKET_PATH)
    listener.listen(1)
    listener.settimeout(RULES["connectTimeoutMs"] / 1000)
    try:
        connection, _ = listener.accept()
    except TimeoutError:
        end()
    # One connection, taken before the app under test exists: the app can never be the client.
    listener.close()
    os.unlink(SOCKET_PATH)
    connection.settimeout(None)
    requests = queue.Queue(maxsize=16)
    last_seen = [time.monotonic()]
    sending = threading.Lock()
    reader = (connection, requests, last_seen, sending)
    threading.Thread(target=read_requests, args=reader, daemon=True).start()
    threading.Thread(target=watch_heartbeat, args=(last_seen,), daemon=True).start()
    desktop = Desktop()
    greeted = False
    while True:
        request = requests.get()
        reply = {"id": request.get("id", 0)}
        try:
            if request["op"] == "hello" and not greeted:
                greeted = True
                desktop.allow_terminals = request["args"].get("allowTerminals") is True
                if os.access(APP_START, os.X_OK):
                    subprocess.Popen([APP_START], cwd="/home/desktop", **quiet)
                result = {"protocol": RULES["protocol"]}
            elif greeted:
                result = desktop.perform(request["op"], request["args"])
            else:
                raise Refusal("DRIVER_REFUSED")
            reply.update(ok=True, result=result)
        except Refusal as refusal:
            reply.update(ok=False, code=refusal.code)
        except Exception:  # the reason may quote the screen, so only the code leaves
            reply.update(ok=False, code="DRIVER_REFUSED")
        send(connection, sending, reply)


def connect():
    """Relays stdio to the driver until either side ends."""
    link = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    for attempt in range(150):
        try:
            link.connect(SOCKET_PATH)
            break
        except OSError:
            if attempt == 149:
                sys.exit(1)
            time.sleep(0.1)

    def inward():
        while chunk := os.read(0, 65536):
            link.sendall(chunk)
        end()

    threading.Thread(target=inward, daemon=True).start()
    while chunk := link.recv(65536):
        view = memoryview(chunk)
        while view:
            view = view[os.write(1, view) :]
    end()


if __name__ == "__main__":
    if sys.argv[1:] == ["serve"]:
        serve()
    elif sys.argv[1:] == ["connect"]:
        connect()
    else:
        sys.exit(2)
