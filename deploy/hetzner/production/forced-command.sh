#!/bin/sh
# Root-owned forced command, not a general-purpose shell. No client-controlled arguments.
set -eu
[ "$#" -eq 0 ] && [ "${SSH_ORIGINAL_COMMAND:-}" = 'deploy-production-v1' ] || exit 64
exec /usr/bin/sudo -n /usr/bin/python3 -I /usr/local/libexec/anna-production-deploy/receive-production.py
