"""A fake form window: Save, a text field, a password field, a fake card field and a label."""

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gtk  # noqa: E402

window = Gtk.Window(title="Demo form")
window.set_default_size(420, 360)
box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
window.add(box)

status = Gtk.Label(label="Idle")
box.pack_start(status, False, False, 4)


def field(label, secret=False):
    caption = Gtk.Label(label=label, xalign=0)
    entry = Gtk.Entry()
    entry.set_visibility(not secret)
    caption.set_mnemonic_widget(entry)
    box.pack_start(caption, False, False, 0)
    box.pack_start(entry, False, False, 0)
    return entry


notes = field("Notes")
field("Password", secret=True)
field("Card number")
save = Gtk.Button(label="Save")
save.connect("clicked", lambda _b: status.set_text("Saved"))
box.pack_start(save, False, False, 4)
scroller = Gtk.ScrolledWindow()
scroller.set_size_request(-1, 80)
scroller.add(Gtk.Label(label="\n".join("line %d" % n for n in range(60))))
box.pack_start(scroller, True, True, 0)
window.connect("destroy", Gtk.main_quit)
window.show_all()
notes.grab_focus()
Gtk.main()
