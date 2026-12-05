/** The read-only SSH tool. Off until the user writes a host inventory in their own home folder. */
export const SSH_READ_TOOL_NAME = 'ssh.read';

/** Lists the inventory's host names; touches no network. */
export const SSH_READ_HOSTS_OPERATION = 'hosts';

/** The user-level inventory, relative to the home folder. Never read from a workspace. */
export const SSH_INVENTORY_SEGMENTS = ['.clawai', 'ssh-hosts.json'] as const;

/** The per-call file that holds the pinned host keys. */
export const SSH_HOSTS_FILE_NAME = 'known_hosts';

/**
 * Every remote command, spelled out here. A call picks a name; it never writes
 * a command. `{service}` and `{lines}` are the only holes, and both are checked
 * against a strict shape before they are filled.
 */
export const SSH_REMOTE_COMMANDS = {
  uptime: 'uptime',
  disk: 'df -hP',
  memory: 'free -h',
  processes: 'ps -eo pid,ppid,user,pcpu,pmem,etime,comm --sort=-pcpu',
  os: 'cat /etc/os-release && uname -srm',
  ports: 'ss -lntu',
  containers: "docker ps --all --no-trunc --format '{{.Names}} {{.Image}} {{.Status}}'",
  'service-status': 'systemctl status --no-pager --lines=0 -- {service}',
  'service-logs': 'journalctl --no-pager --output=short-iso --lines={lines} --unit={service}',
} as const;

/** No leading dash (an option), no space, quote or shell character. */
export const SSH_SERVICE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.@-]{0,99}$/u;
export const SSH_HOST_ALIAS_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u;
export const SSH_USER_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]{0,31}$/u;
export const SSH_HOSTNAME_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/u;
export const SSH_IPV6_PATTERN = /^[0-9a-fA-F]{0,4}(?::[0-9a-fA-F]{0,4}){2,7}$/u;
export const SSH_HOST_KEY_PATTERN =
  /^(ssh-ed25519|ecdsa-sha2-nistp(?:256|384|521)|ssh-rsa) ([A-Za-z0-9+/]{16,2000}={0,2})$/u;
/** ssh expands `%` and `${}` inside file paths, and a quote or control character ends the value. */
export const SSH_UNSAFE_PATH_PATTERN = /[%$"\p{Cc}]/u;

export const SSH_DEFAULT_PORT = 22;
export const SSH_DEFAULT_LOG_LINES = 100;
export const SSH_MAX_LOG_LINES = 500;
export const SSH_MAX_HOSTS = 32;
export const SSH_MAX_INVENTORY_BYTES = 65_536;
export const SSH_OUTPUT_LIMIT_BYTES = 65_536;
export const SSH_TIMEOUT_MS = 60_000;
export const SSH_CONNECT_TIMEOUT_SECONDS = 15;
/** The exit status ssh keeps for its own failures (connection, key, authentication). */
export const SSH_TRANSPORT_EXIT_CODE = 255;

/**
 * Options that never change. `-F none` drops every config file, so nothing the
 * user or a project wrote there can add a proxy, a forward or a local command.
 */
export const SSH_FIXED_ARGUMENTS: readonly string[] = [
  ...['-F', 'none', '-T', '-n', '-a', '-x', '-e', 'none'],
  ...[
    'BatchMode=yes',
    'StrictHostKeyChecking=yes',
    'GlobalKnownHostsFile=none',
    'UpdateHostKeys=no',
    'VerifyHostKeyDNS=no',
    'CheckHostIP=no',
    'ForwardAgent=no',
    'ForwardX11=no',
    'ClearAllForwardings=yes',
    'Tunnel=no',
    'PermitLocalCommand=no',
    'ProxyCommand=none',
    'ProxyJump=none',
    'ControlMaster=no',
    'ControlPath=none',
    'ControlPersist=no',
    'PubkeyAuthentication=yes',
    'PreferredAuthentications=publickey',
    'PasswordAuthentication=no',
    'KbdInteractiveAuthentication=no',
    'GSSAPIAuthentication=no',
    'HostbasedAuthentication=no',
    'IdentitiesOnly=yes',
    'IdentityAgent=none',
    'RequestTTY=no',
    `ConnectTimeout=${String(SSH_CONNECT_TIMEOUT_SECONDS)}`,
  ].flatMap((option) => ['-o', option]),
];
