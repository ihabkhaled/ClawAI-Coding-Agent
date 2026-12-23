/**
 * Credential stores under home that a sandboxed command must not read.
 *
 * Reads elsewhere stay allowed, because a compiler needs `/usr` and a package
 * manager its cache; what must not leak is the thing that authenticates you.
 */
export const SANDBOX_CREDENTIAL_PATHS: readonly string[] = [
  '.ssh',
  '.aws',
  '.azure',
  '.gnupg',
  '.kube',
  '.docker',
  '.config/gcloud',
  '.config/gh',
  '.netrc',
  '.npmrc',
  '.pypirc',
  '.git-credentials',
];

/** Where the workspace is mounted inside a container. */
export const CONTAINER_WORKSPACE = '/workspace';

/** Process ceiling inside a container, so a fork bomb stops at the wall. */
export const CONTAINER_PIDS_LIMIT = 512;

export const COMMAND_SANDBOX_MODES = ['off', 'auto', 'bubblewrap', 'seatbelt', 'docker'] as const;

/** The relay's port. The network namespace is the command's own, so it cannot clash. */
export const SANDBOX_RELAY_PORT = 3128;

/**
 * Host sockets (Docker, D-Bus, the SSH agent, Windows interop under WSL) live
 * here. Any of them would be a way around the proxy, so with domain rules the
 * directory is replaced by an empty one.
 */
export const SANDBOX_RUNTIME_DIRECTORY = '/run';

/** NixOS keeps its programs under `/run`; restored read-only when it exists. */
export const SANDBOX_RUNTIME_PROGRAMS = '/run/current-system';

/**
 * Runs inside the sandbox with `node -e`: argv is the socket, the port, then
 * the command. It holds no rule and no secret. Killing or replacing it only cuts
 * the command off, because every decision is made by the proxy outside.
 */
export const SANDBOX_RELAY_SOURCE = [
  "const net=require('node:net'),os=require('node:os'),{spawn}=require('node:child_process');",
  'const [socketPath,port,command,...args]=process.argv.slice(1);',
  'delete process.env.ELECTRON_RUN_AS_NODE;',
  "const fail=(code,error)=>{process.stderr.write('ClawAI sandbox: '+error.message+'\\n');process.exit(code);};",
  'const server=net.createServer((inner)=>{const outer=net.connect(socketPath);',
  "inner.on('error',()=>outer.destroy());outer.on('error',()=>inner.destroy());",
  "inner.on('close',()=>outer.destroy());outer.on('close',()=>inner.destroy());",
  'inner.pipe(outer);outer.pipe(inner);});',
  "server.on('error',(error)=>fail(126,error));",
  "server.listen(Number(port),'127.0.0.1',()=>{",
  "const child=spawn(command,args,{stdio:'inherit'});",
  "child.on('error',(error)=>fail(127,error));",
  "child.on('exit',(code,signal)=>process.exit(code===null?128+(os.constants.signals[signal]||0):code));",
  '});',
].join('\n');

/** Host helper executables, by mechanism. */
export const SANDBOX_HELPER_EXECUTABLES = {
  bubblewrap: 'bwrap',
  seatbelt: 'sandbox-exec',
  docker: 'docker',
} as const;
