import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const DRIVER = join(__dirname, '..', '..', 'resources', 'desktop', 'desktop_driver.py');
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

/** Loads the real driver source outside its container: only the rules path is redirected. */
const LOAD = `
import os, sys, json
path = sys.argv[1]
source = open(path, encoding="utf-8").read().replace('HERE = "/opt/clawai"', 'HERE = %r' % os.path.dirname(path))
driver = {"__name__": "driver"}
exec(compile(source, path, "exec"), driver)
`;

function run(script: string): unknown {
  const ran = spawnSync(PYTHON, ['-I', '-c', LOAD + script, DRIVER], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (ran.status !== 0) throw new Error(ran.stderr);
  return JSON.parse(ran.stdout) as unknown;
}

describe('desktop driver', () => {
  it('case 31: lists only windows of processes of its own user', () => {
    const listed = run(`
from types import SimpleNamespace as N
os.getuid = lambda: 10001
owners = {"/proc/11": 10001, "/proc/22": 12345}
os.stat = lambda path: N(st_uid=owners[path])
desktop = object.__new__(driver["Desktop"])
desktop.x = N(AnyPropertyType=0)
desktop.display = N(intern_atom=lambda name: name)
desktop.root = N(get_full_property=lambda atom, kind: N(value=[1, 2, 3, 4]))
desktop.window = lambda xid: {"xid": xid, "pid": {1: 11, 2: 22, 3: 0, 4: 33}[xid]}
print(json.dumps([w["xid"] for w in desktop.windows()]))
`);
    // Another user's, one that names no process, and one whose process is gone are all left out.
    expect(listed).toEqual([1]);
  });

  it('case 48: the reader thread answers a ping while the desktop thread is busy', () => {
    const seen = run(`
import io, queue, threading
ended = []
driver["end"] = lambda: ended.append(1) or sys.exit(0)
class Link:
    sent = b""
    def makefile(self, mode):
        return io.BytesIO(b'{"id":0,"op":"ping","args":{}}\\n')
    def sendall(self, data):
        Link.sent += data
requests = queue.Queue()
try:
    driver["read_requests"](Link(), requests, [0], threading.Lock())
except SystemExit:
    pass
print(json.dumps({"sent": Link.sent.decode(), "queued": requests.qsize()}))
`);
    expect(seen).toEqual({ sent: '{"id": 0, "ok": true, "result": {}}\n', queued: 0 });
  });
});
