/**
 * Safe DOM construction helpers for Chrome Extension UI Kit components.
 * All text content is assigned via textContent / Text nodes.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Append child nodes or text strings to a parent node, flattening arrays
 * and ignoring null, undefined, and boolean placeholders.
 *
 * @param {Node} parent
 * @param {Array<Node|string|number|boolean|null|undefined|Array>} children
 */
function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || typeof child === 'boolean') {
      continue;
    }
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

/**
 * Create an HTML element with optional attributes and children.
 *
 * @param {string} tag - HTML tag name.
 * @param {Record<string, any>} [attrs] - Attributes/properties (className, id, textContent, dataset, style, or standard attributes).
 * @param {...(Node|string|number|boolean|null|undefined|Array)} children - Child nodes or text values.
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);

  if (attrs && typeof attrs === 'object') {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) {
        continue;
      }
      if (key === 'className' || key === 'class') {
        node.className = String(value);
      } else if (key === 'id') {
        node.id = String(value);
      } else if (key === 'textContent') {
        node.textContent = String(value);
      } else if (key === 'dataset' && typeof value === 'object') {
        for (const [dataKey, dataVal] of Object.entries(value)) {
          if (dataVal !== null && dataVal !== undefined) {
            node.dataset[dataKey] = String(dataVal);
          }
        }
      } else if (key === 'style' && typeof value === 'object') {
        for (const [styleKey, styleVal] of Object.entries(value)) {
          if (styleVal !== null && styleVal !== undefined) {
            node.style[styleKey] = String(styleVal);
          }
        }
      } else if (key === 'value' && ('value' in node)) {
        node.value = String(value);
      } else if (value === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }

  appendChildren(node, children);
  return node;
}

/**
 * Remove all child nodes from an element safely.
 *
 * @param {Element} node
 */
export function clear(node) {
  if (!node) return;
  if (typeof node.replaceChildren === 'function') {
    node.replaceChildren();
  } else {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }
}

/**
 * Safely set textContent on a node.
 *
 * @param {Node|null|undefined} node
 * @param {string|number|null|undefined} value
 */
export function setText(node, value) {
  if (!node) return;
  node.textContent = value === null || value === undefined ? '' : String(value);
}

/**
 * Create an SVG namespaced element with optional attributes and children.
 *
 * @param {string} tag - SVG tag name (e.g., 'svg', 'path').
 * @param {Record<string, any>} [attrs] - Attributes map.
 * @param {...(Node|string|number|boolean|null|undefined|Array)} children
 * @returns {SVGElement}
 */
export function createSvgEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);

  if (attrs && typeof attrs === 'object') {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) {
        continue;
      }
      if (key === 'className' || key === 'class') {
        node.setAttribute('class', String(value));
      } else if (key === 'style' && typeof value === 'object') {
        for (const [styleKey, styleVal] of Object.entries(value)) {
          if (styleVal !== null && styleVal !== undefined) {
            node.style[styleKey] = String(styleVal);
          }
        }
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }

  appendChildren(node, children);
  return node;
}
