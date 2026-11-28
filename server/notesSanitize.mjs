/** Санитайзер текста стикера: только B/I и размер фрагмента в em. */

const ALLOWED_TAGS = new Set(['b', 'strong', 'i', 'em', 'br', 'div', 'p', 'span']);
const FONT_SIZE_PATTERN = /^\d+(?:\.\d+)?em$/;

const ENTITIES = [
  ['&nbsp;', ' '],
  ['&amp;', '&'],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&#39;', "'"],
];

function decodeEntities(text) {
  let result = text;
  for (const [entity, char] of ENTITIES) result = result.split(entity).join(char);
  return result;
}

/**
 * Оставляет допустимые теги и один безопасный стиль — размер шрифта в em.
 * @returns {{ html: string, plain: string }}
 */
export function sanitizeStickerContent(input) {
  const source = typeof input === 'string' ? input : '';
  const clean = source
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  let html = '';
  let plain = '';
  let index = 0;

  while (index < clean.length) {
    const open = clean.indexOf('<', index);
    if (open === -1) {
      const text = clean.slice(index);
      html += text;
      plain += decodeEntities(text);
      break;
    }
    if (open > index) {
      const text = clean.slice(index, open);
      html += text;
      plain += decodeEntities(text);
    }
    const close = clean.indexOf('>', open);
    if (close === -1) {
      plain += decodeEntities(clean.slice(open));
      break;
    }

    const raw = clean.slice(open + 1, close);
    const isClosing = raw.startsWith('/');
    const name = raw
      .replace(/^\//, '')
      .split(/[\s/]/)[0]
      .toLowerCase();

    if (ALLOWED_TAGS.has(name)) {
      if (name === 'br') {
        html += '<br>';
        plain += '\n';
      } else if (name === 'div' || name === 'p') {
        if (isClosing) {
          html += `</${name}>`;
          plain += '\n';
        } else {
          html += `<${name}>`;
        }
      } else if (name === 'span') {
        if (isClosing) {
          html += '</span>';
        } else {
          const styleMatch = raw.match(/style\s*=\s*"([^"]*)"/i);
          const fontSize = styleMatch
            ? (styleMatch[1].match(/font-size\s*:\s*([^;"]+)/i)?.[1] ?? '')
                .trim()
                .toLowerCase()
            : '';
          const fontSizeValue = Number.parseFloat(fontSize);
          const safeFontSize =
            FONT_SIZE_PATTERN.test(fontSize) && fontSizeValue >= 0.5 && fontSizeValue <= 3;
          html += safeFontSize
            ? `<span style="font-size: ${fontSize}">`
            : '<span>';
        }
      } else if (isClosing) {
        html += `</${name}>`;
      } else {
        html += `<${name}>`;
      }
    }

    index = close + 1;
  }

  return { html, plain };
}