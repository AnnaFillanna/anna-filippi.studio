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
