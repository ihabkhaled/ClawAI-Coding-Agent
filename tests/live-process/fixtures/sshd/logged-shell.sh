#!/bin/sh
# Test double: records the exact command the client sent, then runs it as the server's shell would.
printf '%s\n' "$SSH_ORIGINAL_COMMAND" >> /var/log/ssh-commands
exec /bin/sh -c "$SSH_ORIGINAL_COMMAND"
