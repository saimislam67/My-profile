'use strict';

const imageFormats = [
  { type: 'image/jpeg', ext: '.jpg', match: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  { type: 'image/png', ext: '.png', match: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  { type: 'image/webp', ext: '.webp', match: (buffer) => buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP' },
  { type: 'image/gif', ext: '.gif', match: (buffer) => buffer.toString('ascii', 0, 3) === 'GIF' }
];

function detectImageFormat(buffer, declaredType) {
  return imageFormats.find((format) => format.type === declaredType && format.match(buffer)) || null;
}

module.exports = { detectImageFormat };
