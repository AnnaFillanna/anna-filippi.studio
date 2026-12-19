import { rm } from 'node:fs/promises';

export async function cleanupDocker(command, containers, volume, temporaryDirectory) {
  const errors = [];
  for (const container of containers.filter(Boolean)) {
    try {
      command('rm', '-f', container);
    } catch (error) {
      errors.push(error);
    }
  }
  if (volume) {
    try {
      command('volume', 'rm', volume);
    } catch (error) {
      errors.push(error);
    }
  }
  try {
    await rm(temporaryDirectory, { recursive: true, force: true });
  } catch (error) {
    errors.push(error);
  }
  if (errors.length) throw new AggregateError(errors, 'Docker test cleanup failed.');
}

// nginx -t checks configuration in a separate process. Docker can publish the
// host port before the container entrypoint has started the Nginx listener.
export function waitForNginx(command, container, port) {
  const address = '00000000:' + port.toString(16).toUpperCase().padStart(4, '0');
  command('exec', container, 'sh', '-ec', `
    for i in $(seq 1 100); do
      if awk -v addr="$1" '$2 == addr && $4 == "0A" { found=1 } END { exit !found }' /proc/net/tcp; then
        exit 0
      fi
      sleep 0.1
    done
    echo "Nginx listener $1 not ready after 10 seconds" >&2
    exit 1
  `, 'wait-nginx', address);
}
