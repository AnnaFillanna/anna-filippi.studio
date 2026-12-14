#!/bin/bash
set -euo pipefail
[[ "${DEPLOY_HOST:-}" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]]
[[ "${GITHUB_SHA:-}" =~ ^[a-f0-9]{40}$ ]]
[[ -n "${DEPLOY_KNOWN_HOSTS:-}" && -n "${DEPLOY_SSH_KEY:-}" ]]
sha256sum --check anna-staging-release.tar.gz.sha256
umask 077
ssh_dir="$(mktemp -d)"
trap 'rm -f "$ssh_dir/key" "$ssh_dir/known_hosts"; rmdir "$ssh_dir"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" > "$ssh_dir/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$ssh_dir/known_hosts"
[[ "$(ssh-keygen -lf "$ssh_dir/known_hosts" -E sha256 | wc -l)" -eq 1 ]]
[[ "$(ssh-keygen -lf "$ssh_dir/known_hosts" -E sha256 | awk '{print $2, $4}')" == \
  "SHA256:dfG9NBQNQSnkfD/fvkX5eWVUVZhjeq5vpiQAeBEarz0 (ED25519)" ]]
digest="$(sha256sum anna-staging-release.tar.gz | cut -d ' ' -f 1)"
size="$(wc -c < anna-staging-release.tar.gz | tr -d ' ')"
{
  printf '%s %s %s\n' "$digest" "$GITHUB_SHA" "$size"
  cat anna-staging-release.tar.gz
} | ssh -T -i "$ssh_dir/key" \
    -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
    -o "UserKnownHostsFile=$ssh_dir/known_hosts" -o GlobalKnownHostsFile=/dev/null \
    -o UpdateHostKeys=no -o ConnectTimeout=15 \
    "anna-production-deploy@$DEPLOY_HOST" deploy-production-v1
