import fs from 'node:fs/promises';

const tailBytes = 64 * 1024;
const modelPattern = /"model":\s*"(claude-[^"]+)"/g;

// The model id of the last assistant line in the transcript's tail, or '' when there is none.
export async function lastModel(transcriptPath: string): Promise<string> {
  let file: fs.FileHandle;
  try {
    file = await fs.open(transcriptPath, 'r');
  } catch {
    return '';
  }
  try {
    const { size } = await file.stat();
    const length = Math.min(size, tailBytes);
    const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, size - length);
    let model = '';
    for (const match of buffer.toString('utf8', 0, bytesRead).matchAll(modelPattern)) model = match[1] ?? model;
    return model;
  } finally {
    await file.close();
  }
}
