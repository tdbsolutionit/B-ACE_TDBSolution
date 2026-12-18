import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileTypeFromFile } from 'file-type';
import ExcelJS from 'exceljs';

test('file signature detection works in the CommonJS API runtime', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bace-file-type-'));
  try {
    const path = join(dir, 'image.png');
    await writeFile(path, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aX8AAAAASUVORK5CYII=', 'base64'));
    assert.equal((await fileTypeFromFile(path))?.mime, 'image/png');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('ExcelJS streaming read and write remain compatible with the patched unzipper', async () => {
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Report').getCell('A1').value = 'B-ACE';
  const buffer = await workbook.xlsx.writeBuffer();
  const restored = new ExcelJS.Workbook();
  await restored.xlsx.read(Readable.from([Buffer.from(buffer)]));
  assert.equal(restored.getWorksheet('Report')?.getCell('A1').value, 'B-ACE');
});
