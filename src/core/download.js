'use strict';

const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');
const { ensureDir } = require('./fsutil');

function resolveLocalPath(url) {
  if (!url) return null;
  if (url.startsWith('file:')) return fileURLToPath(url);
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url) && fs.existsSync(url)) return url;
  return null;
}

async function downloadToFile(url, destPath, options = {}) {
  ensureDir(path.dirname(destPath));
  const tmpPath = `${destPath}.part`;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

  const localPath = resolveLocalPath(url);
  if (localPath) {
    const stat = fs.statSync(localPath);
    fs.copyFileSync(localPath, tmpPath);
    if (onProgress) onProgress({ received: stat.size, total: stat.size });
    fs.renameSync(tmpPath, destPath);
    return { bytes: stat.size, path: destPath };
  }

  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) {
    throw new Error(`Download failed (${response.status}) for ${url}`);
  }

  const total = Number(response.headers.get('content-length')) || 0;
  const file = fs.createWriteStream(tmpPath);
  let received = 0;

  try {
    if (!response.body) {
      const buffer = Buffer.from(await response.arrayBuffer());
      fs.writeFileSync(tmpPath, buffer);
      received = buffer.length;
      if (onProgress) onProgress({ received, total: total || received });
    } else {
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        received += chunk.length;
        if (!file.write(chunk)) {
          await new Promise((resolve) => file.once('drain', resolve));
        }
        if (onProgress) onProgress({ received, total });
      }
      await new Promise((resolve, reject) => {
        file.end((error) => (error ? reject(error) : resolve()));
      });
    }
  } catch (error) {
    file.destroy();
    fs.rmSync(tmpPath, { force: true });
    throw error;
  }

  fs.renameSync(tmpPath, destPath);
  return { bytes: received, path: destPath };
}

module.exports = {
  downloadToFile,
  resolveLocalPath,
};
