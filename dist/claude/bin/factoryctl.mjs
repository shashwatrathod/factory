#!/usr/bin/env node
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = /* @__PURE__ */ Symbol.for("yaml.alias");
    var DOC = /* @__PURE__ */ Symbol.for("yaml.document");
    var MAP = /* @__PURE__ */ Symbol.for("yaml.map");
    var PAIR = /* @__PURE__ */ Symbol.for("yaml.pair");
    var SCALAR = /* @__PURE__ */ Symbol.for("yaml.scalar");
    var SEQ = /* @__PURE__ */ Symbol.for("yaml.seq");
    var NODE_TYPE = /* @__PURE__ */ Symbol.for("yaml.node.type");
    var isAlias = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap3 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap3;
    exports.isNode = isNode;
    exports.isPair = isPair;
    exports.isScalar = isScalar;
    exports.isSeq = isSeq;
  }
});

// node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity = require_identity();
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove node");
    function visit(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    function visit_(key, node, visitor, path20) {
      const ctrl = callVisitor(key, node, visitor, path20);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path20, ctrl);
        return visit_(key, ctrl, visitor, path20);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path20 = Object.freeze(path20.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path20);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path20 = Object.freeze(path20.concat(node));
          const ck = visit_("key", node.key, visitor, path20);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path20);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path20) {
      const ctrl = await callVisitor(key, node, visitor, path20);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path20, ctrl);
        return visitAsync_(key, ctrl, visitor, path20);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path20 = Object.freeze(path20.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path20);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path20 = Object.freeze(path20.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path20);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path20);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path20) {
      if (typeof visitor === "function")
        return visitor(key, node, path20);
      if (identity.isMap(node))
        return visitor.Map?.(key, node, path20);
      if (identity.isSeq(node))
        return visitor.Seq?.(key, node, path20);
      if (identity.isPair(node))
        return visitor.Pair?.(key, node, path20);
      if (identity.isScalar(node))
        return visitor.Scalar?.(key, node, path20);
      if (identity.isAlias(node))
        return visitor.Alias?.(key, node, path20);
      return void 0;
    }
    function replaceNode(key, path20, node) {
      const parent = path20[path20.length - 1];
      if (identity.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit;
    exports.visitAsync = visitAsync;
  }
});

// node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version] = parts;
            if (version === "1.1" || version === "1.2") {
              this.yaml.version = version;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version);
              onError(6, `Unsupported YAML version ${version}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines3 = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
          const tags = {};
          visit.visit(doc.contents, (_key, node) => {
            if (identity.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines3.push(`%TAG ${handle} ${prefix}`);
        }
        return lines3.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit = require_visit();
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit.visit(doc, {
            Node: (_key, node) => {
              if (identity.isAlias(node) || identity.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        if (found && ctx) {
          const { anchors: anchors2, doc: doc2, maxAliasCount } = ctx;
          let data = anchors2.get(found);
          if (!data) {
            toJS.toJS(found, null, ctx);
            data = anchors2.get(found);
          }
          if (data?.res === void 0) {
            const msg = "This should not happen: Alias anchor was not resolved?";
            throw new ReferenceError(msg);
          }
          if (maxAliasCount >= 0) {
            data.count += 1;
            if (data.aliasCount === 0)
              data.aliasCount = getAliasCount(doc2, found, anchors2);
            if (data.count * data.aliasCount > maxAliasCount) {
              const msg = "Excessive alias count indicates a resource exhaustion attack";
              throw new ReferenceError(msg);
            }
          }
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const source = this.resolve(ctx.doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        return ctx.anchors.get(source).res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx) {
      if (identity.isDocument(value))
        value = value.contents;
      if (identity.isNode(value))
        return value;
      if (identity.isPair(value)) {
        const map = ctx.schema[identity.MAP].createNode?.(ctx.schema, null, ctx);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity.MAP] : Symbol.iterator in Object(value) ? schema[identity.SEQ] : schema[identity.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode;
  }
});

// node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema, path20, value) {
      let v = value;
      for (let i = path20.length - 1; i >= 0; --i) {
        const k = path20[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path20) => path20 == null || typeof path20 === "object" && !!path20[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy.schema = schema;
        copy.items = copy.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path20, value) {
        if (isEmptyPath(path20))
          this.add(value);
        else {
          const [key, ...rest] = path20;
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path20) {
        const [key, ...rest] = path20;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path20, keepScalar) {
        const [key, ...rest] = path20;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity.isScalar(node) ? node.value : node;
        else
          return identity.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path20) {
        const [key, ...rest] = path20;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path20, value) {
        const [key, ...rest] = path20;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text2, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text2;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text2.length <= endStep)
        return text2;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text2, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text2[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text2[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text2, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next = text2[i + 1];
            if (next && next !== " " && next !== "\n" && next !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text2[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text2;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text2;
      if (onFold)
        onFold();
      let res = text2.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text2.length;
        if (fold === 0)
          res = `
${indent}${text2.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text2[fold]}\\`;
          res += `
${indent}${text2.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text2, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text2[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text2[++i];
        } else {
          do {
            ch = text2[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text2[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
        if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
          str += json.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json[i + 1]) {
            case "u":
              {
                str += json.slice(start, i);
                const code = json.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str += "\\x" + code.substr(2);
                    else
                      str += json.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json.slice(start, i) + "\n\n";
                while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json.slice(start) : json;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx, onComment, onChompKeep) {
      if (identity.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge2 = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge2.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge2.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge2.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map, it);
      else
        mergeValue(ctx, map, source);
    }
    function mergeValue(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge2;
  }
});

// node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge2 = require_merge();
    var stringify = require_stringify();
    var identity = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge2.isMergeKey(ctx, key))
        merge2.addMergeToJSMap(ctx, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity.isNode(key) && ctx?.doc) {
        const strCtx = stringify.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity.isNode(key))
          key = key.clone(schema);
        if (identity.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines3 = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines3.push("");
          addCommentBefore(ctx, lines3, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines3.push("");
            addCommentBefore(ctx, lines3, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines3.push(blockItemPrefix + str2);
      }
      let str;
      if (lines3.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines3[0];
        for (let i = 1; i < lines3.length; ++i) {
          const line = lines3[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines3 = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity.isNode(item)) {
          if (item.spaceBefore)
            lines3.push("");
          addCommentBefore(ctx, lines3, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines3.push("");
            addCommentBefore(ctx, lines3, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines3.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines3.reduce((sum2, line) => sum2 + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines3.push(str);
        linesAtValue = lines3.length;
      }
      const { start, end } = flowChars;
      if (lines3.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines3.reduce((sum2, line) => sum2 + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines3)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines3.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines3, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines3.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map.items.sort(schema.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map, item);
        return map;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap;
    exports.findPair = findPair;
  }
});

// node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLMap = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx) => YAMLMap.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map;
  }
});

// node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string;
  }
});

// node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num3 = typeof value === "number" ? value : Number(value);
      if (!isFinite(num3))
        return isNaN(num3) ? ".nan" : num3 < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num3 = Number(node.value);
        return isFinite(num3) ? num3.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines3 = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines3[i] = str.substr(o, lineWidth);
          }
          str = lines3.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity.isPair(item))
            continue;
          else if (identity.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity = require_identity();
    var toJS = require_toJS();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num3 = Number(node.value);
        return isFinite(num3) ? num3.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap.findPair(this.items, key);
        return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
      resolve(map, onError) {
        if (identity.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num3 = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num3(60) + num3(p), num3(0));
      return sign === "-" ? num3(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num3 = (n) => n;
      if (typeof value === "bigint")
        num3 = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num3(-1);
      }
      const _60 = num3(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge2 = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge2.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema;
  }
});

// node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge2 = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge2.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge2.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge2.merge) ? schemaTags.concat(merge2.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge2.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge: merge2, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge2);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity.MAP, { value: map.map });
        Object.defineProperty(this, identity.SCALAR, { value: string.string });
        Object.defineProperty(this, identity.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports.Schema = Schema;
  }
});

// node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines3 = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines3.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines3.push("---");
      const ctx = stringify.createStringifyContext(doc, options);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines3.length !== 1)
          lines3.unshift("");
        const cs = commentString(doc.commentBefore);
        lines3.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines3.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines3.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines3[lines3.length - 1] === "---") {
          lines3[lines3.length - 1] = `--- ${body}`;
        } else
          lines3.push(body);
      } else {
        lines3.push(stringify.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines3.push("...");
            lines3.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines3.push(`... ${cs}`);
          }
        } else {
          lines3.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines3[lines3.length - 1] !== "")
            lines3.push("");
          lines3.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines3.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version });
        this.setSchema(version, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity.NODE_TYPE]: { value: identity.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path20, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path20, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx);
        if (flow && identity.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path20) {
        if (Collection.isEmptyPath(path20)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path20) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path20, keepScalar) {
        if (Collection.isEmptyPath(path20))
          return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity.isCollection(this.contents) ? this.contents.getIn(path20, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path20) {
        if (Collection.isEmptyPath(path20))
          return this.contents !== void 0;
        return identity.isCollection(this.contents) ? this.contents.hasIn(path20) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path20, value) {
        if (Collection.isEmptyPath(path20)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path20), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path20, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version, options = {}) {
        if (typeof version === "number")
          version = String(version);
        let opt;
        switch (version) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version;
            else
              this.directives = new directives.Directives({ version });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
        onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap.YAMLMap;
      const map = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep + cb;
              sep = "";
              break;
            }
            case "newline":
              if (comment)
                sep += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap3 = fc.start.source === "{";
      const fcName = isMap3 ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap3 ? YAMLMap.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap3 && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap3 && !sep && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap3 && !props.found && ctx.options.strict) {
              if (sep)
                for (const st of sep) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap3) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap.YAMLMap(ctx.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap3 ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines3 = scalar.source ? splitLines(scalar.source) : [];
      let chompStart = lines3.length;
      for (let i = lines3.length - 1; i >= 0; --i) {
        const content = lines3[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines3.length > 0 ? "\n".repeat(Math.max(1, lines3.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header.indent;
      let offset = scalar.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines3[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines3.length - 1; i >= chompStart; --i) {
        if (lines3[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines3[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines3[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep === " ")
            sep = "\n";
          else if (!prevMoreIndented && sep === "\n")
            sep = "\n\n";
          value += sep + indent.slice(trimIndent) + content;
          sep = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep === "\n")
            value += "\n";
          else
            sep = "\n";
        } else {
          value += sep + content;
          sep = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines3.length; ++i)
            value += "\n" + lines3[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines3 = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines3.push([split[i], split[i + 1]]);
      return lines3;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return unfoldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return unfoldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function unfoldLines(source) {
      const line = /(.*?)\r?\n/sy;
      let match = line.exec(source);
      if (!match)
        return source;
      let trimEnd, trimBoth;
      try {
        trimEnd = new RegExp("(?<![ 	])[ 	]+$");
        trimBoth = new RegExp("^[ 	]+|(?<![ 	])[ 	]+$", "g");
      } catch {
        trimEnd = /[ \t]+$/;
        trimBoth = /^[ \t]+|[ \t]+$/g;
      }
      let res = match[1].replace(trimEnd, "");
      let sep = " ";
      let pos = line.lastIndex;
      while (match = line.exec(source)) {
        const lm = match[1].replace(trimBoth, "");
        if (lm === "") {
          if (sep === "\n")
            res += sep;
          else
            sep = "\n";
        } else {
          res += sep + lm;
          sep = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next = source[++i];
          const cc = escapeCodes[next];
          if (cc)
            res += cc;
          else if (next === "\n") {
            next = source[i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "\r" && source[i + 1] === "\n") {
            next = source[++i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "x" || next === "u" || next === "U") {
            const length = next === "x" ? 2 : next === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
          if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context2) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context2;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context2.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context2 = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context2;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep)
        for (const st of sep)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK = /* @__PURE__ */ Symbol("break visit");
    var SKIP = /* @__PURE__ */ Symbol("skip children");
    var REMOVE = /* @__PURE__ */ Symbol("remove item");
    function visit(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit.BREAK = BREAK;
    visit.SKIP = SKIP;
    visit.REMOVE = REMOVE;
    visit.itemAtPath = (cst, path20) => {
      let item = cst;
      for (const [field, index] of path20) {
        const tok = item?.[field];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit.parentCollection = (cst, path20) => {
      const parent = visit.itemAtPath(cst, path20.slice(0, -1));
      const field = path20[path20.length - 1][0];
      const coll = parent?.[field];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path20, item, visitor) {
      let ctrl = visitor(item, path20);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field of ["key", "value"]) {
        const token = item[field];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path20.concat([[field, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field === "key")
            ctrl = ctrl(item, path20);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path20) : ctrl;
    }
    exports.visit = visit;
  }
});

// node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i2 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next = this.buffer[i + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i += 1;
                ch = "\n";
                next = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list, type) {
      for (let i = 0; i < list.length; ++i)
        if (list[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list) {
      for (let i = 0; i < list.length; ++i) {
        switch (list[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep;
          if (scalar.end) {
            sep = scalar.end;
            sep.push(this.sourceToken);
            delete scalar.end;
          } else
            sep = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep = it.sep;
                  sep.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs21 = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs21, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs21);
              } else {
                Object.assign(it, { key: fs21, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs21 = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs21, sep: [] });
              else if (it.sep)
                this.stack.push(fs21);
              else
                Object.assign(it, { key: fs21, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep = fc.end.splice(1, fc.end.length);
            sep.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser;
  }
});

// node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse3(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument(src, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse3;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument;
    exports.stringify = stringify;
  }
});

// node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity.isAlias;
    exports.isCollection = identity.isCollection;
    exports.isDocument = identity.isDocument;
    exports.isMap = identity.isMap;
    exports.isNode = identity.isNode;
    exports.isPair = identity.isPair;
    exports.isScalar = identity.isScalar;
    exports.isSeq = identity.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit.visit;
    exports.visitAsync = visit.visitAsync;
  }
});

// core/factoryctl/bin/factoryctl.mjs
import fs20 from "node:fs";

// core/factoryctl/lib/util.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
var FactoryError = class extends Error {
  constructor(message, code = 1) {
    super(message);
    this.exitCode = code;
  }
};
var now = () => (/* @__PURE__ */ new Date()).toISOString();
function git(cwd, args, opts = {}) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (e) {
    if (opts.allowFail) return null;
    throw new FactoryError(`git ${args.join(" ")} failed: ${(e.stderr || e.message).toString().trim()}`);
  }
}
function sh(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: "utf8", ...opts });
}
function repoRoot(cwd = process.cwd()) {
  const common = git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"], { allowFail: true });
  if (common && path.basename(common) === ".git") return path.dirname(common);
  return git(cwd, ["rev-parse", "--show-toplevel"], { allowFail: true }) || path.resolve(cwd);
}
function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw new FactoryError(`cannot read ${file}: ${e.message}`);
  }
}
function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}
var writeJson = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + "\n");
function slugify(text2, max = 40) {
  return String(text2).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/, "") || "task";
}
function globToRegExp(glob) {
  let g = glob.replace(/^\.\//, "").replace(/\/$/, "");
  if (!/[*?]/.test(g)) return new RegExp(`^${g.replace(/[.+^${}()|[\]\\]/g, "\\$&")}(/.*)?$`);
  let out = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*" && g[i + 1] === "*") {
      if (g[i + 2] === "/") {
        out += "(?:.*/)?";
        i += 2;
      } else {
        out += ".*";
        i += 1;
      }
    } else if (c === "*") out += "[^/]*";
    else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}
var matchAny = (file, globs = []) => globs.some((g) => globToRegExp(g).test(file));
function parseArgs(argv) {
  const out = { _: [], flags: {}, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      out.rest = argv.slice(i + 1);
      break;
    }
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 0) out.flags[a.slice(2, eq)] = a.slice(eq + 1);
      else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) out.flags[a.slice(2)] = argv[++i];
      else out.flags[a.slice(2)] = true;
    } else out._.push(a);
  }
  return out;
}
function assetDir(name) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, "..", name),
    path.join(here, "..", "..", "..", "src", name)
  ];
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) throw new FactoryError(`asset directory "${name}" not found near ${here}`);
  return found;
}

// core/factoryctl/lib/config.mjs
var import_yaml = __toESM(require_dist(), 1);
import fs2 from "node:fs";
import path2 from "node:path";
var TIERS = ["revival", "greenfield", "oss", "client-production"];
var MODES = ["docker", "host", "auto"];
var TRAILERS = ["block", "allow"];
var FORMATS = ["markdown", "markdown+html", "html"];
var WHEN = /^(always|arch_needed|load_bearing_touched|tier>=(revival|greenfield|oss|client-production)|issue_label:.+)$/;
var loadDefaults = () => import_yaml.default.parse(fs2.readFileSync(path2.join(assetDir("templates"), "factory.default.yaml"), "utf8"));
var isObject = (v) => v && typeof v === "object" && !Array.isArray(v);
function merge(base, over) {
  if (!isObject(base) || !isObject(over)) return over === void 0 ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = merge(base[k], v);
  return out;
}
function mergePipeline(defaults, over) {
  if (!over) return defaults;
  if (!Array.isArray(over)) throw new FactoryError("pipeline must be a list");
  const byId = new Map(defaults.map((s) => [s.id, s]));
  const listed2 = over.map((s) => ({ ...byId.get(s.id) || {}, ...s }));
  const listedIds = new Set(listed2.map((s) => s.id));
  const out = [...listed2];
  defaults.forEach((stage, i) => {
    if (listedIds.has(stage.id)) return;
    const prev = defaults.slice(0, i).reverse().find((p) => out.some((s) => s.id === p.id));
    let at2 = prev ? out.findIndex((s) => s.id === prev.id) + 1 : 0;
    while (prev && at2 < out.length && !defaults.some((d) => d.id === out[at2].id)) at2 += 1;
    out.splice(at2, 0, stage);
  });
  return out;
}
function badFolder(entry) {
  const parts = entry.split("/").filter((p) => p && p !== ".");
  return path2.isAbsolute(entry) || entry.includes("..") || !parts.length || parts.some((p) => [".git", ".factory"].includes(p.toLowerCase()));
}
function folderErrors(documents) {
  if (documents === void 0) return [];
  if (!isObject(documents)) return ["documents must be a mapping"];
  const format = documents.format === void 0 || FORMATS.includes(documents.format) ? [] : [`documents.format must be one of ${FORMATS.join(", ")}`];
  return format.concat(["locations", "assets"].flatMap((key) => {
    const list = documents[key];
    if (!Array.isArray(list) || !list.every((e) => typeof e === "string")) return [`documents.${key} must be a list of folders`];
    return list.filter(badFolder).map((e) => `documents.${key}: "${e}" is not allowed; name a folder inside the repository other than its root, .git or .factory`);
  }));
}
function validate(cfg) {
  const errors = folderErrors(cfg.documents);
  if (!TIERS.includes(cfg.tier)) errors.push(`tier must be one of ${TIERS.join(", ")}`);
  if (!MODES.includes(cfg.execution?.mode)) errors.push(`execution.mode must be one of ${MODES.join(", ")}`);
  if (!TRAILERS.includes(cfg.git?.ai_trailers)) errors.push(`git.ai_trailers must be one of ${TRAILERS.join(", ")}`);
  for (const k of ["review_queue_max", "max_diff_lines", "run_timeout_min"]) {
    if (!Number.isInteger(cfg.limits?.[k]) || cfg.limits[k] < 0) errors.push(`limits.${k} must be a non-negative integer`);
  }
  for (const level of ["fast", "full", "deep", "required"]) {
    if (!Array.isArray(cfg.gates?.[level])) errors.push(`gates.${level} must be a list`);
  }
  const ids = /* @__PURE__ */ new Set();
  for (const s of cfg.pipeline) {
    if (!s.id || !s.skill) errors.push(`every pipeline stage needs id and skill (${JSON.stringify(s)})`);
    if (ids.has(s.id)) errors.push(`duplicate stage id ${s.id}`);
    ids.add(s.id);
    if (s.when && !WHEN.test(s.when)) errors.push(`stage ${s.id}: unsupported when "${s.when}"`);
    const g = s.gate;
    if (g && g !== "human" && g !== "auto" && g !== "human_pr") {
      if (!Array.isArray(g.human_if) || !g.human_if.every((c) => WHEN.test(c))) errors.push(`stage ${s.id}: unsupported gate`);
    }
  }
  const pr = cfg.pipeline.find((s) => s.id === "pr");
  if (!pr) errors.push("the pr stage is required");
  else {
    if (pr.enabled === false) errors.push("the pr stage cannot be disabled");
    if (pr.gate !== "human_pr") errors.push("the pr stage must keep gate: human_pr (the factory never merges)");
    if (pr.when && pr.when !== "always") errors.push("the pr stage cannot be conditional");
  }
  if (errors.length) throw new FactoryError(`invalid factory config:
  - ${errors.join("\n  - ")}`, 2);
  return cfg;
}
function configPath(root) {
  return path2.join(root, ".factory", "factory.yaml");
}
function loadConfig(root) {
  const defaults = loadDefaults();
  let repo = {};
  const file = configPath(root);
  if (fs2.existsSync(file)) {
    try {
      repo = import_yaml.default.parse(fs2.readFileSync(file, "utf8")) || {};
    } catch (e) {
      throw new FactoryError(`cannot parse ${file}: ${e.message}`, 2);
    }
  }
  const { pipeline, ...rest } = repo;
  const cfg = merge(defaults, rest);
  cfg.pipeline = mergePipeline(defaults.pipeline, pipeline);
  return validate(cfg);
}

// core/factoryctl/lib/run.mjs
import fs6 from "node:fs";
import path6 from "node:path";
import crypto2 from "node:crypto";

// core/factoryctl/lib/layout.mjs
import fs4 from "node:fs";
import path4 from "node:path";

// core/factoryctl/lib/projects.mjs
import fs3 from "node:fs";
import os from "node:os";
import path3 from "node:path";
import crypto from "node:crypto";
var ID = /^[a-z0-9]+(-[a-z0-9]+)*-[0-9a-f]{6}$/;
var USAGE = "usage: projects add [--path <dir>] | list [--json] | remove <id>";
var factoryHome = () => process.env.FACTORY_HOME || path3.join(os.homedir(), ".factory");
var registryFile = () => path3.join(factoryHome(), "projects.json");
var isProjectId = (id) => typeof id === "string" && id.length <= 60 && ID.test(id);
var real = (p) => {
  try {
    return fs3.realpathSync(p);
  } catch {
    return path3.resolve(p);
  }
};
function projectId(root) {
  const dir = real(root);
  const slug = path3.basename(dir).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "project";
  return `${slug}-${crypto.createHash("sha256").update(dir).digest("hex").slice(0, 6)}`;
}
function load() {
  const file = registryFile();
  const bad = (reason) => Object.assign(new FactoryError(`cannot read ${file}: ${reason}`), { reason });
  let doc = { version: 1, projects: [] };
  try {
    doc = JSON.parse(fs3.readFileSync(file, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw bad(e.message);
  }
  if (!doc || typeof doc !== "object" || doc.version !== 1) throw bad(`unsupported version ${doc?.version}`);
  if (!Array.isArray(doc.projects)) throw bad("projects must be an array");
  return doc.projects;
}
var usable = (e) => e && typeof e === "object" && isProjectId(e.id) && typeof e.root === "string" && path3.isAbsolute(e.root);
var readRegistry = () => load().filter(usable);
function save(projects) {
  const file = registryFile();
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs3.mkdirSync(path3.dirname(file), { recursive: true });
    fs3.writeFileSync(tmp, `${JSON.stringify({ version: 1, projects }, null, 2)}
`);
    fs3.renameSync(tmp, file);
  } catch (e) {
    fs3.rmSync(tmp, { force: true });
    throw Object.assign(new FactoryError(`cannot write ${file}: ${e.message}`), { reason: e.message });
  }
}
function addProject(dir) {
  let isDir = false;
  try {
    isDir = fs3.statSync(dir).isDirectory();
  } catch {
  }
  if (!isDir) throw new FactoryError(`not a directory: ${dir}`);
  const root = real(repoRoot(real(dir)));
  const id = projectId(root);
  const all = load();
  const known = all.find((p) => p?.id === id);
  if (known) return { project: known, added: false };
  const project = { id, name: path3.basename(root), root, added: now() };
  save([...all, project]);
  return { project, added: true };
}
function removeProject(id) {
  const all = load();
  const hit = all.find((p) => p?.id === id);
  if (!hit) throw new FactoryError(`no project "${id}"`);
  save(all.filter((p) => p !== hit));
  return hit;
}
var folderExists = (root) => {
  try {
    return fs3.statSync(root).isDirectory();
  } catch {
    return false;
  }
};
function registryResolver() {
  return {
    resolve: (id) => isProjectId(id) ? readRegistry().find((p) => p.id === id)?.root ?? null : null,
    list: () => readRegistry()
  };
}
function projectsCommand(sub, more, flags) {
  const usage = () => new FactoryError(USAGE);
  if (sub === "add") {
    if (flags.path !== void 0 && typeof flags.path !== "string") throw usage();
    const { project, added } = addProject(flags.path ?? process.cwd());
    return `${added ? "registered" : "already registered"} ${project.id}  ${project.root}`;
  }
  if (sub === "list") {
    const all = readRegistry().map((p) => ({ ...p, available: folderExists(p.root) }));
    if (flags.json) return all;
    return all.length ? all.map((p) => `${p.id}  ${p.name}  ${p.root}${p.available ? "" : "  (missing)"}`).join("\n") : "no projects registered";
  }
  if (sub === "remove" && more[0]) return `removed ${removeProject(more[0]).id}`;
  throw usage();
}

// core/factoryctl/lib/layout.mjs
var CONFIG = ".factory/factory.yaml";
var IGNORE = ".factory/.gitignore";
var CHARTER = ".factory/CHARTER.md";
var LEGACY_CHARTER = "docs/factory/CHARTER.md";
var HUMAN_OWNED = [CHARTER, LEGACY_CHARTER, CONFIG, IGNORE];
var has = (root, rel) => fs4.existsSync(path4.join(root, rel));
var isLegacy = (root) => !has(root, CHARTER) && has(root, LEGACY_CHARTER);
var charterRel = (root) => isLegacy(root) ? LEGACY_CHARTER : CHARTER;
var decisionsRel = (root) => isLegacy(root) ? "docs/factory/decisions" : ".factory/decisions";
var isSetUp = (root) => [CONFIG, CHARTER, LEGACY_CHARTER].some((f) => has(root, f));
var modeOf = (root) => git(root, ["check-ignore", "-q", CONFIG], { allowFail: true }) !== null ? "private" : "team";
function hidingRule(root) {
  if (modeOf(root) !== "private") return null;
  const [, source, line, pattern] = git(root, ["check-ignore", "-v", CONFIG]).split("	")[0].match(/^(.*?):(\d+):(.*)$/);
  return `${source}:${line} "${pattern}"`;
}
var real2 = (p) => {
  try {
    return fs4.realpathSync(p);
  } catch {
    return path4.resolve(p);
  }
};
function guarded(root) {
  const dir = path4.join(root, ".factory");
  try {
    if (!fs4.statSync(dir).isDirectory()) return false;
  } catch {
    return false;
  }
  return real2(dir) !== real2(factoryHome()) || isSetUp(root);
}
var policyFiles = (root) => ({ charter: path4.join(root, charterRel(root)), config: path4.join(root, CONFIG) });
var configPaths = (root) => ({
  mode: modeOf(root),
  ...policyFiles(root),
  decisions: path4.join(root, decisionsRel(root)),
  protected: [charterRel(root), CONFIG, IGNORE, ".factory/current"]
});
var UNATTENDED_NEEDS_TEAM = "unattended runs need team mode: CI and cron cannot see private files";
function requirePolicy(root, { unattended = false } = {}) {
  for (const [what, file] of [["config", path4.join(root, CONFIG)], ["charter", path4.join(root, charterRel(root))]]) {
    if (!fs4.existsSync(file)) throw new FactoryError(`no factory ${what} at ${file}; run init first`, 2);
  }
  if (unattended && modeOf(root) === "private") throw new FactoryError(UNATTENDED_NEEDS_TEAM, 2);
}
function ignoreRuntime(root, ...names) {
  for (const name of names) {
    const file = path4.join(root, ".factory", name, ".gitignore");
    if (!fs4.existsSync(file)) writeFile(file, "*\n");
  }
}
function agentsSection(root, tier, { absolute = false } = {}) {
  const at2 = (rel) => absolute ? path4.join(root, rel) : rel;
  const vars = { tier, charter: at2(charterRel(root)), decisions: at2(decisionsRel(root)) };
  return fs4.readFileSync(path4.join(assetDir("templates"), "agents-section.md"), "utf8").replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k]);
}

// core/factoryctl/lib/policy.mjs
import fs5 from "node:fs";
import path5 from "node:path";
var COPIES = { charter: "CHARTER.md", config: "factory.yaml" };
var liveFiles = (root) => ({ charter: charterRel(root), config: CONFIG });
var bytes = (file) => {
  try {
    return fs5.readFileSync(file);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
};
function copyPolicy(root, dir) {
  const record = {};
  for (const [kind, rel] of Object.entries(liveFiles(root))) {
    const live = bytes(path5.join(root, rel));
    const copy = path5.join(dir, "policy", COPIES[kind]);
    if (live) writeFile(copy, live);
    else fs5.rmSync(copy, { force: true });
    record[kind] = live ? rel : null;
  }
  return record;
}
function policyChanges(root, dir, record) {
  if (!record) return [];
  return Object.entries(liveFiles(root)).flatMap(([kind, rel]) => {
    const live = bytes(path5.join(root, rel));
    const recorded = record[kind];
    if (!recorded) return live ? [rel] : [];
    const copy = bytes(path5.join(dir, "policy", COPIES[kind]));
    return live && copy && live.equals(copy) ? [] : [live ? rel : recorded];
  });
}
function requireUnchangedPolicy(root, dir, record) {
  const changed = policyChanges(root, dir, record);
  if (changed.length) {
    throw new FactoryError(`policy changed since this run started: ${changed.join(", ")}; review the change (the copy from the start is in ${dir}/policy/), then a human runs: factoryctl run policy accept`, 2);
  }
}

// core/factoryctl/lib/run.mjs
var runsDir = (root) => path6.join(root, ".factory", "runs");
var runDir = (root, id) => path6.join(runsDir(root), id);
var currentFile = (root) => path6.join(root, ".factory", "current");
function currentId(root) {
  try {
    return fs6.readFileSync(currentFile(root), "utf8").trim() || null;
  } catch {
    return null;
  }
}
function loadRun(root, id = currentId(root)) {
  if (!id) throw new FactoryError("no current run; pass --run <id>");
  if (!/^[\w.-]+$/.test(id)) throw new FactoryError(`bad run id: ${id}`);
  const run = readJson(path6.join(runDir(root, id), "run.json"));
  if (!run) throw new FactoryError(`run not found: ${id}`);
  return run;
}
function saveRun(root, run) {
  run.updated = now();
  writeJson(path6.join(runDir(root, run.id), "run.json"), run);
  return run;
}
var listRuns = (root) => {
  if (!fs6.existsSync(runsDir(root))) return [];
  return fs6.readdirSync(runsDir(root)).filter((id) => !id.startsWith(".")).map((id) => readJson(path6.join(runDir(root, id), "run.json"))).filter(Boolean).sort((a, b) => b.created.localeCompare(a.created));
};
function addEvent(root, id, type, data = {}, extra = {}) {
  const dir = runDir(root, id);
  if (!fs6.existsSync(dir)) return;
  fs6.appendFileSync(path6.join(dir, "events.jsonl"), JSON.stringify({ ts: now(), run: id, type, ...extra, data }) + "\n");
}
function newRun(root, { task, issue, unattended = false, arch }) {
  const cfg = loadConfig(root);
  if (issue && !task) {
    const res = sh("gh", ["issue", "view", String(issue), "--json", "title,labels"], { cwd: root });
    if (res.status !== 0) throw new FactoryError(`cannot read issue #${issue}: ${res.stderr?.trim() || res.error?.message}`);
    const data = JSON.parse(res.stdout);
    task = data.title;
    var labels = data.labels.map((l) => l.name);
  }
  if (!task) throw new FactoryError("a task or --issue is required");
  const existing = issue && listRuns(root).find((r) => r.issue === Number(issue) && !["done", "failed"].includes(r.status));
  if (existing) throw new FactoryError(`issue #${issue} already has run ${existing.id} (${existing.status}); resume it instead`);
  const stamp2 = now().replace(/[-:]/g, "").slice(0, 15).replace("T", "-");
  let id = `${stamp2}-${issue ? `issue-${issue}` : slugify(task, 32)}`;
  for (let n = 2; fs6.existsSync(runDir(root, id)); n++) id = `${id.replace(/-\d$/, "")}-${n}`;
  const run = {
    id,
    task,
    issue: issue ? Number(issue) : null,
    labels: labels || [],
    status: "running",
    reason: null,
    unattended,
    arch_override: arch ?? null,
    arch_needed: arch ?? null,
    base: git(root, ["rev-parse", "HEAD"], { allowFail: true }),
    base_branch: git(root, ["rev-parse", "--abbrev-ref", "HEAD"], { allowFail: true }),
    branch: null,
    worktree: null,
    pr: null,
    slices: 1,
    slice: 1,
    created: now(),
    stages: cfg.pipeline.map((s) => ({ ...s, status: "pending", iterations: 0, red: 0, verdict: null }))
  };
  ignoreRuntime(root, "runs");
  for (const sub of ["arch", "spec", "logs", "gates"]) fs6.mkdirSync(path6.join(runDir(root, id), sub), { recursive: true });
  run.policy = copyPolicy(root, runDir(root, id));
  saveRun(root, run);
  writeFile(currentFile(root), id + "\n");
  addEvent(root, id, "run.created", { task, issue: run.issue, unattended });
  return run;
}
function setCurrent(root, id) {
  loadRun(root, id);
  writeFile(currentFile(root), id + "\n");
}
var stageOf = (run, id) => {
  const s = run.stages.find((x) => x.id === id);
  if (!s) throw new FactoryError(`unknown stage ${id}; stages: ${run.stages.map((x) => x.id).join(", ")}`);
  return s;
};
function changedFiles(root, run) {
  if (!run.worktree || !fs6.existsSync(run.worktree)) return [];
  const tracked = git(run.worktree, ["diff", "--name-only", "--no-renames", run.base], { allowFail: true }) || "";
  const untracked = git(run.worktree, ["ls-files", "--others", "--exclude-standard"], { allowFail: true }) || "";
  return [...new Set([...tracked.split("\n"), ...untracked.split("\n")].filter(Boolean))];
}
function fingerprint(root, run) {
  if (!run.worktree || !fs6.existsSync(run.worktree)) return null;
  const hash = crypto2.createHash("sha256");
  for (const file of changedFiles(root, run).sort()) {
    const full2 = path6.join(run.worktree, file);
    hash.update(`${file}\0`);
    hash.update(fs6.existsSync(full2) && fs6.statSync(full2).isFile() ? fs6.readFileSync(full2) : "deleted");
  }
  return hash.digest("hex");
}
function diffLines(run, cfg) {
  if (!run.worktree || !fs6.existsSync(run.worktree)) return 0;
  const exclude = [...cfg.paths.tests, ...cfg.paths.generated, "docs/factory/decisions/**", ".factory/decisions/**"];
  const out = git(run.worktree, ["diff", "--numstat", run.slice_base || run.base], { allowFail: true }) || "";
  return out.split("\n").filter(Boolean).reduce((sum2, line) => {
    const [add, del, file] = line.split("	");
    return matchAny(file, exclude) ? sum2 : sum2 + (Number(add) || 0) + (Number(del) || 0);
  }, 0);
}
function evalCondition(cond, { root, run, cfg }) {
  if (!cond || cond === "always") return true;
  if (cond === "arch_needed") return run.arch_needed === true;
  if (cond === "load_bearing_touched") return changedFiles(root, run).some((f) => matchAny(f, cfg.paths.load_bearing));
  if (cond.startsWith("tier>=")) return TIERS.indexOf(cfg.tier) >= TIERS.indexOf(cond.slice(6));
  if (cond.startsWith("issue_label:")) return run.labels.includes(cond.slice("issue_label:".length));
  return false;
}
function needsHuman(stage, ctx) {
  if (stage.gate === "human") return true;
  if (stage.gate?.human_if) return stage.gate.human_if.some((c) => evalCondition(c, ctx));
  return false;
}
var gateFile = (root, id, name) => path6.join(runDir(root, id), "gates", `approval-${name}.json`);
var ARTIFACTS = { architect: "arch/ARCHITECTURE.md", spec: "spec/SPEC.md" };
var artifactOf = (cfg, name) => name === "architect" && cfg.documents.format === "html" ? "arch/ARCHITECTURE.html" : ARTIFACTS[name] || null;
var OUTPUTS = {
  markdown: { architect: ["arch/ARCHITECTURE.md", "arch/ADR.md"], spec: ["spec/SPEC.md"] },
  "markdown+html": { architect: ["arch/ARCHITECTURE.md", "arch/ADR.md", "arch/ARCHITECTURE.html", "arch/ADR.html"], spec: ["spec/SPEC.md", "spec/SPEC.html"] },
  html: { architect: ["arch/ARCHITECTURE.html", "arch/ADR.md", "arch/ADR.html"], spec: ["spec/SPEC.md", "spec/SPEC.html"] }
};
function leftOver(root, run, cfg) {
  if (cfg.documents.format !== "html" || !fs6.existsSync(path6.join(runDir(root, run.id), ARTIFACTS.architect))) return null;
  return `${ARTIFACTS.architect} also exists, but documents.format is html: carry anything still current into arch/ARCHITECTURE.html, then delete ${ARTIFACTS.architect}`;
}
function documentsOf(root, run, cfg, id) {
  const { format, locations } = cfg.documents;
  const gate = id === "architect" ? null : readGate(root, run.id, "architect");
  const design = gate?.status === "approved" ? gate.artifact : null;
  if (format === "markdown" && !locations.length && !design?.endsWith(".html")) return {};
  const outputs = OUTPUTS[format][id];
  return { documents: { format, locations, ...outputs && { outputs }, ...design && { design } } };
}
function requestGate(root, run, name, artifact = artifactOf(name === "architect" ? loadConfig(root) : null, name)) {
  const refused = name === "architect" && leftOver(root, run, loadConfig(root));
  if (refused) throw new FactoryError(refused);
  const gate = { name, status: "pending", artifact, requested: now(), decided: null, by: null, comment: null };
  writeJson(gateFile(root, run.id, name), gate);
  addEvent(root, run.id, "gate.requested", { gate: name, artifact });
  return gate;
}
function readGate(root, id, name) {
  if (!/^[\w-]+$/.test(name)) throw new FactoryError(`bad gate name: ${name}`);
  return readJson(gateFile(root, id, name));
}
function decideGate(root, id, name, decision, { by = "chat", comment = "" } = {}) {
  if (!["approve", "reject"].includes(decision)) throw new FactoryError("decision must be approve or reject");
  const gate = readGate(root, id, name);
  if (!gate) throw new FactoryError(`no gate "${name}" on run ${id}`);
  if (gate.status !== "pending") throw new FactoryError(`gate "${name}" was already ${gate.status}`);
  Object.assign(gate, { status: decision === "approve" ? "approved" : "rejected", decided: now(), by, comment });
  writeJson(gateFile(root, id, name), gate);
  addEvent(root, id, "gate.decided", { gate: name, decision, by, comment });
  return gate;
}
function block(root, run, reason) {
  run.status = "blocked";
  run.reason = reason;
  saveRun(root, run);
  addEvent(root, run.id, "run.blocked", { reason });
  return run;
}
function refuseIfBlocked(run) {
  if (run.status === "blocked") throw new FactoryError(`run is blocked (${run.reason}); only \`run retry\` can continue it`, 2);
}
function retry(root, run) {
  if (run.status !== "blocked") throw new FactoryError(`run is ${run.status}, not blocked`);
  for (const s of run.stages) if (["failed", "running"].includes(s.status)) Object.assign(s, { status: "pending", iterations: 0, red: 0, verdict: null });
  addEvent(root, run.id, "run.retried", { was: run.reason });
  run.status = "running";
  run.reason = null;
  return saveRun(root, run);
}
function provideTemplates(root, run, stage) {
  if (!stage.skill) return;
  for (const name of [stage.skill, `factory-${stage.skill}`]) {
    const refs = path6.join(assetDir("skills"), name, "references");
    if (fs6.existsSync(refs)) fs6.cpSync(refs, path6.join(runDir(root, run.id), "templates"), { recursive: true });
  }
}
var checkPolicy = (root, run) => requireUnchangedPolicy(root, runDir(root, run.id), run.policy);
var changedPolicy = (root, run) => policyChanges(root, runDir(root, run.id), run.policy);
var isFinished = (run) => ["pr_open", "done", "failed"].includes(run.status);
var OVERTAKEN = "policy was accepted while this was under way; nothing was recorded, run it again";
function reloadForEvidence(root, run) {
  const fresh = loadRun(root, run.id);
  if ((fresh.policy_accepts ?? 0) !== (run.policy_accepts ?? 0)) throw new FactoryError(OVERTAKEN, 2);
  checkPolicy(root, fresh);
  Object.assign(run, fresh);
}
function refuseOvertakenReview(run, id) {
  const running = (name) => run.stages.find((s) => s.id === name && s.status === "running");
  const stage = running(id) || running("revise");
  if (stage?.overtaken) {
    throw new FactoryError(`policy was accepted while this was under way; nothing was recorded. Start the ${stage.id} stage again (run stage start ${stage.id}), then the reviewer`, 2);
  }
}
var CHECKED_STAGES = ["implement", "revise", "verify", "critique", "pr"];
function acceptPolicy(root, run) {
  for (const rel of Object.values(liveFiles(root))) {
    if (!fs6.existsSync(path6.join(root, rel))) throw new FactoryError(`cannot accept: ${path6.join(root, rel)} is missing`, 2);
  }
  const files = policyChanges(root, runDir(root, run.id), run.policy);
  if (!files.length) return files;
  run.gate = null;
  run.revert_check = null;
  run.policy_accepts = (run.policy_accepts ?? 0) + 1;
  if (run.status === "awaiting_human" && !run.stages.some((s) => s.status === "gated")) run.status = "running";
  for (const stage of run.stages) {
    if (stage.status === "running" && ["verify", "critique", "revise"].includes(stage.id)) stage.overtaken = true;
    if (stage.id !== "verify" && stage.id !== "critique") continue;
    stage.verdict = null;
    stage.iterations = 0;
    if (["ok", "gated", "skipped"].includes(stage.status)) stage.status = "pending";
  }
  saveRun(root, run);
  run.policy = copyPolicy(root, runDir(root, run.id));
  saveRun(root, run);
  addEvent(root, run.id, "policy.accepted", { files });
  return files;
}
function startStage(root, run, id) {
  const stage = stageOf(run, id);
  if (CHECKED_STAGES.includes(id)) checkPolicy(root, run);
  refuseIfBlocked(run);
  stage.status = "running";
  stage.iterations += 1;
  stage.red = 0;
  stage.verdict = null;
  delete stage.overtaken;
  if (id === "implement" || id === "revise") {
    run.gate = null;
    run.revert_check = null;
  }
  stage.started = now();
  stage.ended = null;
  run.status = "running";
  run.reason = null;
  saveRun(root, run);
  provideTemplates(root, run, stage);
  addEvent(root, run.id, "stage.start", { iteration: stage.iterations }, { stage: id });
  return stage;
}
function unmet(root, run, stage, cfg) {
  if (stage.id === "architect" && run.arch_needed === null) return "record the decision first: run set arch_needed=true|false";
  const arch = artifactOf(cfg, "architect");
  if (stage.id === "architect" && run.arch_needed && !fs6.existsSync(path6.join(runDir(root, run.id), arch)))
    return `arch_needed is true but ${arch} does not exist`;
  const refused = stage.id === "architect" && run.arch_needed && leftOver(root, run, cfg);
  if (refused) return refused;
  if (stage.id === "spec" && !fs6.existsSync(path6.join(runDir(root, run.id), ARTIFACTS.spec))) return `${ARTIFACTS.spec} does not exist`;
  const tree = fingerprint(root, run);
  const stale = (evidence) => (evidence?.tree ?? null) !== tree;
  if (stage.id === "implement" || stage.id === "revise") {
    if (run.gate?.status !== "GREEN") return "the last full gate run is not GREEN";
    if (stale(run.gate)) return "files changed after the last full gate run; run the gates again";
    const owned = changedFiles(root, run).filter((f) => HUMAN_OWNED.includes(f));
    if (owned.length) return `the change edits human-owned files: ${owned.join(", ")}`;
  }
  if (stage.id === "implement" && diffLines(run, cfg) > cfg.limits.max_diff_lines)
    return `diff has ${diffLines(run, cfg)} non-test lines, over limits.max_diff_lines=${cfg.limits.max_diff_lines}`;
  if (stage.id === "verify" || stage.id === "critique") {
    if (stage.verdict?.verdict !== "ACCEPT") return `no ACCEPT verdict recorded for ${stage.id}`;
    if (stale(stage.verdict)) return "files changed after the verdict; verify again";
  }
  if (stage.id === "pr" || stage.id === "revise") {
    for (const review of run.stages.filter((x) => x.id === "verify" || x.id === "critique")) {
      if (review.enabled === false || review.status === "skipped" || !evalCondition(review.when, { root, run, cfg })) continue;
      if (review.verdict?.verdict !== "ACCEPT") return `${review.id} has not accepted the ${stage.id === "revise" ? "revised " : ""}change`;
      if (stale(review.verdict)) return `files changed after ${review.id} accepted them`;
    }
  }
  if (stage.id === "pr" && !run.pr) return "record the PR first: run set pr=<url>";
  return null;
}
function endStage(root, run, id, { status = "ok", note = "" } = {}) {
  if (!["ok", "fail", "skipped"].includes(status)) throw new FactoryError("status must be ok, fail or skipped");
  if (CHECKED_STAGES.includes(id)) checkPolicy(root, run);
  const cfg = loadConfig(root);
  const stage = stageOf(run, id);
  if (status === "skipped" && ["implement", "verify", "pr"].includes(id)) throw new FactoryError(`${id} cannot be skipped by hand`);
  if (status === "ok") {
    refuseIfBlocked(run);
    const why = unmet(root, run, stage, cfg);
    if (why) throw new FactoryError(`cannot mark ${id} ok: ${why}`, 2);
  }
  stage.ended = now();
  stage.note = note || stage.note;
  addEvent(root, run.id, "stage.end", { status, note }, { stage: id });
  if (status === "fail") {
    const target = stage.loop?.on_reject;
    const max = stage.loop?.max_iterations ?? 1;
    stage.status = "failed";
    if (target && stage.iterations <= max) {
      const from = run.stages.findIndex((s) => s.id === target);
      const to = run.stages.indexOf(stage);
      for (const s of run.stages.slice(from, to + 1)) if (s.status !== "skipped") s.status = "pending";
      saveRun(root, run);
      return run;
    }
    return block(root, run, target ? `max_iterations_exceeded at ${id}` : `stage ${id} failed: ${note || "no reason given"}`);
  }
  if (status === "ok" && needsHuman(stage, { root, run, cfg })) {
    stage.status = "gated";
    requestGate(root, run, id, artifactOf(cfg, id));
    run.status = "awaiting_human";
  } else {
    stage.status = status;
    if (id === "pr" || id === "revise") run.status = "pr_open";
  }
  return saveRun(root, run);
}
function nextAction(root, run) {
  const cfg = loadConfig(root);
  if (["blocked", "failed"].includes(run.status)) return { action: "halt", status: run.status, reason: run.reason };
  if (run.status === "done") return { action: "done", status: run.status };
  for (; ; ) {
    const stage = run.stages.find((s) => {
      if (["ok", "skipped"].includes(s.status)) return false;
      if (s.trigger && !s.triggered) return false;
      return true;
    });
    if (!stage) {
      if (!run.pr) return { action: "halt", status: "blocked", reason: "pipeline ended without a PR" };
      run.status = "pr_open";
      saveRun(root, run);
      return { action: "done", status: "pr_open", pr: run.pr };
    }
    if (stage.status === "gated") {
      const gate = readGate(root, run.id, stage.id);
      if (gate?.status === "approved") {
        stage.status = "ok";
        run.status = "running";
        saveRun(root, run);
        continue;
      }
      if (gate?.status === "rejected") {
        stage.status = "pending";
        stage.feedback = gate.comment || "rejected without a comment";
        run.status = "running";
        saveRun(root, run);
        continue;
      }
      return { action: "await_gate", gate: stage.id, artifact: gate?.artifact, run_dir: runDir(root, run.id), unattended: run.unattended };
    }
    if (stage.id === "pr" && run.slice < run.slices) {
      run.slice += 1;
      run.slice_base = run.worktree && git(run.worktree, ["rev-parse", "HEAD"], { allowFail: true }) || run.slice_base || run.base;
      for (const s of run.stages) if (["implement", "verify", "critique"].includes(s.id)) Object.assign(s, { status: "pending", iterations: 0 });
      saveRun(root, run);
      continue;
    }
    const skip = stage.enabled === false ? "disabled" : !evalCondition(stage.when, { root, run, cfg }) ? `when ${stage.when} is false` : null;
    if (skip) {
      stage.status = "skipped";
      stage.note = skip;
      saveRun(root, run);
      addEvent(root, run.id, "stage.skipped", { reason: skip }, { stage: stage.id });
      continue;
    }
    const tier = ["triage", "spec", "implement", "revise"].includes(stage.id) ? "fast" : "deep";
    return {
      action: "stage",
      stage: stage.id,
      skill: stage.skill,
      agent: stage.agent || null,
      model: stage.model || (stage.agent ? cfg.models[stage.model_tier || tier] : null),
      iteration: stage.iterations + 1,
      slice: run.slices > 1 ? `${run.slice}/${run.slices}` : void 0,
      feedback: stage.feedback,
      debate: stage.debate,
      run: run.id,
      run_dir: runDir(root, run.id),
      worktree: run.worktree,
      ...policyFiles(root),
      ...documentsOf(root, run, cfg, stage.id),
      unattended: run.unattended
    };
  }
}
function syncRuns(root) {
  for (const run of listRuns(root).filter((r) => r.status === "pr_open" && r.pr?.startsWith("local:") && r.branch)) {
    const tip = git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${run.branch}`], { allowFail: true });
    const merged = tip && tip !== run.base && git(root, ["merge-base", "--is-ancestor", tip, run.base_branch], { allowFail: true }) !== null;
    if (tip && !merged) continue;
    run.status = "done";
    run.reason = merged ? "merged" : "closed";
    saveRun(root, run);
  }
  for (const run of listRuns(root).filter((r) => r.status === "pr_open" && /^https:\/\//.test(r.pr || ""))) {
    const res = sh("gh", ["pr", "view", run.pr, "--json", "state,reviewDecision"], { cwd: root });
    if (res.status !== 0) continue;
    const data = JSON.parse(res.stdout);
    run.review = data.reviewDecision || null;
    if (data.state !== "OPEN") {
      run.status = "done";
      run.reason = data.state.toLowerCase();
    }
    saveRun(root, run);
  }
}
function checkStop(root, run = null, { sync = true } = {}) {
  const cfg = loadConfig(root);
  const reasons = [];
  if (sync) syncRuns(root);
  const queue = listRuns(root).filter((r) => r.status === "pr_open" && r.id !== run?.id).length;
  if (cfg.stop_conditions.includes("review_queue_full") && queue >= cfg.limits.review_queue_max)
    reasons.push(`review_queue_full: ${queue} PR(s) await review, limit ${cfg.limits.review_queue_max}`);
  if (run?.status === "blocked") reasons.push(run.reason);
  if (run && cfg.stop_conditions.includes("diff_too_large") && diffLines(run, cfg) > cfg.limits.max_diff_lines)
    reasons.push(`diff_too_large: ${diffLines(run, cfg)} lines, limit ${cfg.limits.max_diff_lines}`);
  if (run && cfg.stop_conditions.includes("protected_path_touched_without_approval")) {
    const touched = changedFiles(root, run).filter((f) => matchAny(f, cfg.paths.protected) && !(run.approved_paths || []).includes(f));
    if (touched.length) reasons.push(`protected_path_touched_without_approval: ${touched.join(", ")}`);
  }
  return reasons;
}
function trigger(root, run, name) {
  const stage = run.stages.find((s) => s.trigger === name);
  if (!stage) throw new FactoryError(`no stage is triggered by ${name}`);
  const max = stage.loop?.max_iterations ?? 1;
  if (stage.iterations >= max) return block(root, run, `max_iterations_exceeded at ${stage.id}`);
  stage.triggered = true;
  stage.status = "pending";
  run.gate = null;
  run.revert_check = null;
  for (const s of run.stages) if (s.id === "verify" || s.id === "critique") s.verdict = null;
  run.status = "running";
  saveRun(root, run);
  addEvent(root, run.id, "stage.triggered", { trigger: name }, { stage: stage.id });
  return run;
}

// core/factoryctl/lib/cost.mjs
import fs7 from "node:fs";
import os2 from "node:os";
import path7 from "node:path";
import crypto3 from "node:crypto";

// core/factoryctl/lib/pricing.mjs
var AS_OF = "2026-12-22";
var KINDS = ["input", "output", "cache_read", "cache_write_5m", "cache_write_1h"];
var LONG_PROMPT_OVER = 1e5;
var FAST_DOUBLED = ["claude-opus-5-6", "claude-opus-5-5", "claude-fable-5-2"];
var P = (input, output, cache_read, cache_read_assumed = false) => ({ input, output, cache_read, cache_read_assumed });
var OPUS_5 = P(5, 25, 0.5);
var FABLE_OLD = P(10, 50, 0.25);
var DEFAULT_PRICES = {
  "claude-opus-5-6": P(4, 20, 0.2),
  "claude-sonnet-5-6": P(2, 10, 0.1),
  "claude-opus-5-5": P(4, 20, 0.2),
  "claude-sonnet-5-5": P(2, 10, 0.1),
  "claude-haiku-5-5": P(0.1, 0.5, 0.01, true),
  "claude-fable-5-2": P(8, 40, 0.2),
  "claude-mythos-5-2": P(8, 40, 0.2),
  "claude-fable-5-1": FABLE_OLD,
  "claude-fable-5": P(10, 50, 1),
  "claude-mythos-5-1": FABLE_OLD,
  "claude-opus-5": OPUS_5,
  "claude-opus-4-8": OPUS_5,
  "claude-opus-4-7": OPUS_5,
  "claude-opus-4-6": OPUS_5,
  "claude-sonnet-5": P(2, 10, 0.2),
  "claude-sonnet-4-6": P(3, 15, 0.3)
};
var HAIKU_LONG = { input: 0.5, output: 2.5, cache_read: 0.05, cache_write_5m: 0.625, cache_write_1h: 1 };
var r9 = (x) => Math.round(x * 1e9) / 1e9;
var r6 = (x) => Math.round(x * 1e6) / 1e6;
var isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var num = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
var withWrites = (r) => ({
  input: r.input,
  output: r.output,
  cache_read: r.cache_read,
  cache_write_5m: r.cache_write_5m ?? r9(1.25 * r.input),
  cache_write_1h: r.cache_write_1h ?? r9(2 * r.input)
});
var entryFor = (id, rates, assumed) => ({
  rates: withWrites(rates),
  cache_read_assumed: assumed,
  long_prompt: id === "claude-haiku-5-5" ? { ...HAIKU_LONG } : null,
  fast_multiplier: FAST_DOUBLED.includes(id) ? 2 : 1
});
function priceTable(cfg) {
  const problems = [];
  const models = {};
  for (const [id, d] of Object.entries(DEFAULT_PRICES)) models[id] = entryFor(id, d, d.cache_read_assumed);
  const table = { as_of: AS_OF, models };
  const pricing = cfg?.pricing;
  if (pricing === void 0) return { table, problems };
  if (!isMap(pricing)) return { table, problems: ["pricing: must be a map"] };
  if (pricing.models === void 0) return { table, problems };
  if (!isMap(pricing.models)) return { table, problems: ["pricing.models: must be a map"] };
  for (const [id, over] of Object.entries(pricing.models)) {
    const at2 = `pricing.models.${id}`;
    const start = problems.length;
    if (!isMap(over)) {
      problems.push(`${at2}: must be a map of kinds`);
    } else {
      for (const [k, v] of Object.entries(over)) {
        if (!KINDS.includes(k)) problems.push(`${at2}: unknown key "${k}" (allowed: ${KINDS.join(", ")})`);
        else if (!num(v)) problems.push(`${at2}.${k}: must be a non-negative number (got ${JSON.stringify(v)})`);
      }
      const known = Object.hasOwn(DEFAULT_PRICES, id);
      if (!known) {
        for (const k of ["input", "output", "cache_read"]) if (over[k] === void 0) problems.push(`${at2}: missing ${k}`);
      }
      if (problems.length === start) {
        const base = known ? DEFAULT_PRICES[id] : {};
        models[id] = entryFor(id, { ...base, ...over }, over.cache_read === void 0 && base.cache_read_assumed === true);
      }
    }
    if (problems.length > start) models[id] = null;
  }
  return { table, problems };
}
function lookup(table, model) {
  if (typeof model !== "string") return null;
  const find = (id) => Object.hasOwn(table.models, id) ? { id, entry: table.models[id] } : void 0;
  const hit = find(model) || find(model.replace(/-\d{8}$/, ""));
  return hit && hit.entry ? hit : null;
}
var sum = (rates, tokens) => KINDS.reduce((s, k) => s + (tokens[k] || 0) * rates[k], 0);
function rawUsd(table, model, tokens, speed = "standard", long = false) {
  const hit = lookup(table, model);
  if (!hit) return null;
  const { entry } = hit;
  const rates = long && entry.long_prompt ? entry.long_prompt : entry.rates;
  return sum(rates, tokens) / 1e6 * (speed === "fast" ? entry.fast_multiplier : 1);
}
var isLong = (tokens) => (tokens.input || 0) + (tokens.cache_read || 0) + (tokens.cache_write_5m || 0) + (tokens.cache_write_1h || 0) > LONG_PROMPT_OVER;
function messageUsd(table, model, tokens, speed = "standard") {
  const x = rawUsd(table, model, tokens, speed, isLong(tokens));
  return x === null ? null : r6(x);
}
function repriceRows(rows, table) {
  const unpriced = /* @__PURE__ */ new Set();
  const out = rows.map((row) => {
    let total = null;
    const bad = /* @__PURE__ */ new Set();
    for (const b of row.models || []) {
      const x = rawUsd(table, b.model, b.tokens, b.speed, b.long);
      if (x === null) bad.add(b.model);
      else total = (total ?? 0) + x;
    }
    bad.forEach((m) => unpriced.add(m));
    return { ...row, usd: total === null ? null : r6(total), unpriced: [...bad].sort(), as_of: table.as_of, repriced: true };
  });
  const priced = out.filter((r) => r.usd !== null);
  return { usd: priced.length ? r6(priced.reduce((s, r) => s + r.usd, 0)) : null, unpriced: [...unpriced].sort(), rows: out };
}

// core/factoryctl/lib/cost.mjs
var LOCK_STALE_MS = 3e4;
var SAFE = /^[A-Za-z0-9][\w.-]*$/;
var isMap2 = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
var sha1 = (data) => crypto3.createHash("sha1").update(data).digest("hex");
var r62 = (x) => Math.round(x * 1e6) / 1e6;
var num2 = (v) => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
var zero = () => Object.fromEntries(KINDS.map((k) => [k, 0]));
var text = (file) => {
  try {
    return fs7.readFileSync(file, "utf8");
  } catch {
    return null;
  }
};
var size = (file) => {
  try {
    return fs7.statSync(file).size;
  } catch {
    return null;
  }
};
var costDir = (root, id) => path7.join(runDir(root, id), "cost");
var at = (root, id, name) => path7.join(costDir(root, id), name);
var readSummary = (root, id) => readJson(at(root, id, "summary.json"), null);
function readRecords(root, id) {
  const t = text(at(root, id, "records.jsonl"));
  return t ? t.split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
}
var sleep = (ms2) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms2);
function acquire(dir, waitMs) {
  fs7.mkdirSync(dir, { recursive: true });
  const file = path7.join(dir, "refresh.lock");
  const token = crypto3.randomBytes(8).toString("hex");
  const deadline = Date.now() + waitMs;
  let tookOver = false;
  for (; ; ) {
    try {
      const fd = fs7.openSync(file, "wx");
      fs7.writeSync(fd, JSON.stringify({ pid: process.pid, token }));
      fs7.closeSync(fd);
      return { file, token };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    const age = Date.now() - (fs7.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if (age > LOCK_STALE_MS && !tookOver) {
      tookOver = true;
      try {
        fs7.renameSync(file, `${file}.stale.${process.pid}`);
        fs7.unlinkSync(`${file}.stale.${process.pid}`);
      } catch {
      }
      continue;
    }
    if (Date.now() >= deadline) return null;
    sleep(50);
  }
}
function release({ file, token }) {
  try {
    if (JSON.parse(fs7.readFileSync(file, "utf8")).token === token) fs7.unlinkSync(file);
  } catch {
  }
}
function context(root, run, claudeDir) {
  let buf = Buffer.alloc(0);
  try {
    buf = fs7.readFileSync(path7.join(runDir(root, run.id), "events.jsonl"));
  } catch {
  }
  const sessions = /* @__PURE__ */ new Map();
  const agents = /* @__PURE__ */ new Map();
  const windows = [];
  for (const line of buf.toString("utf8").split("\n")) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isMap2(e)) continue;
    const t = Date.parse(e.ts);
    const session = typeof e.data?.session === "string" && SAFE.test(e.data.session) ? e.data.session : null;
    if (session) sessions.set(session, Math.max(sessions.get(session) ?? -Infinity, Number.isFinite(t) ? t : -Infinity));
    if (typeof e.agent_id === "string" && SAFE.test(e.agent_id)) {
      const a = agents.get(e.agent_id) ?? agents.set(e.agent_id, { first: t, session: null, agent: null }).get(e.agent_id);
      a.session ??= session;
      if (e.type === "hook.SubagentStart" && typeof e.agent === "string") a.agent ??= e.agent;
    }
    if (!Number.isFinite(t) || typeof e.stage !== "string") continue;
    if (e.type === "stage.start") {
      windows.forEach((w) => {
        if (w.end === Infinity) w.end = t;
      });
      windows.push({ stage: e.stage, start: t, end: Infinity });
    } else if (e.type === "stage.end") {
      const w = windows.findLast((x) => x.stage === e.stage && x.end === Infinity);
      if (w) w.end = t;
    }
  }
  const stageAt = (t) => {
    let best = null;
    for (const w of windows) if (w.start <= t && t <= w.end && (!best || w.start >= best.start)) best = w;
    return best ? best.stage : "unattributed";
  };
  const projects = path7.join(claudeDir, "projects");
  let dirs = [];
  try {
    dirs = fs7.readdirSync(projects).sort();
  } catch {
  }
  const find = (rel) => dirs.map((d) => path7.join(projects, d, rel)).find((p) => fs7.statSync(p, { throwIfNoEntry: false })?.isFile()) ?? null;
  const files = [];
  const sessionsMissing = [];
  const agentsMissing = [];
  for (const s of [...sessions.keys()].sort()) {
    const p = find(`${s}.jsonl`);
    if (p) files.push({ path: p, kind: "main", session: s, agent_id: null });
    else sessionsMissing.push(s);
  }
  for (const id of [...agents.keys()].sort()) {
    const a = agents.get(id);
    const p = a.session && find(path7.join(a.session, "subagents", `agent-${id}.jsonl`));
    if (p) files.push({ path: p, kind: "agent", session: a.session, agent_id: id });
    else agentsMissing.push(id);
  }
  let cfg = {};
  const extra = [];
  try {
    cfg = loadConfig(root);
  } catch (e) {
    extra.push(`config could not be loaded: ${String(e.message).split("\n")[0]}`);
  }
  const { table, problems } = priceTable(cfg);
  problems.push(...extra);
  return {
    created: Date.parse(run.created),
    sessions,
    agents,
    stageAt,
    files,
    sessionsMissing,
    agentsMissing,
    table,
    problems,
    hash: sha1(JSON.stringify(table)),
    eventsSize: buf.length
  };
}
function loadState(root, id) {
  try {
    const st = JSON.parse(fs7.readFileSync(at(root, id, "state.json"), "utf8"));
    if (st.version !== 1 || !isMap2(st.files) || size(at(root, id, "records.jsonl")) !== st.records_bytes) return null;
    return st;
  } catch {
    return null;
  }
}
function headOf(file, offset) {
  if (!offset) return null;
  const fd = fs7.openSync(file, "r");
  try {
    const buf = Buffer.alloc(Math.min(offset, 256));
    const n = fs7.readSync(fd, buf, 0, buf.length, 0);
    return sha1(buf.subarray(0, n));
  } finally {
    fs7.closeSync(fd);
  }
}
function unchanged(root, run, ctx) {
  const st = loadState(root, run.id);
  if (!st || st.price_hash !== ctx.hash || st.events_size !== ctx.eventsSize) return null;
  if (!ctx.files.every((f) => st.files[f.path] && size(f.path) === st.files[f.path].size)) return null;
  let s = null;
  try {
    s = readSummary(root, run.id);
  } catch {
  }
  const gone = vanished(st, ctx).length > 0;
  return s && { status: gone ? "kept" : "unchanged", ...gone && { reason: "missing_transcript" }, run: run.id, messages: s.messages, coverage: s.coverage, usd: s.usd, bytes_read: 0, added: 0 };
}
var vanished = (st, ctx) => Object.keys(st.files).filter((p) => !ctx.files.some((f) => f.path === p));
function readFile(f, prev, ctx, recs) {
  const fd = fs7.openSync(f.path, "r");
  let buf;
  let total;
  const from = prev?.offset ?? 0;
  try {
    total = fs7.fstatSync(fd).size;
    buf = Buffer.alloc(Math.max(0, total - from));
    for (let got = 0; got < buf.length; ) {
      const n = fs7.readSync(fd, buf, got, buf.length - got, from + got);
      if (!n) break;
      got += n;
    }
  } finally {
    fs7.closeSync(fd);
  }
  const agent = f.kind === "agent" ? ctx.agents.get(f.agent_id) : null;
  const windowEnd = ctx.sessions.get(f.session);
  const end = buf.lastIndexOf(10) + 1;
  let malformed = prev?.malformed ?? 0;
  let added = 0;
  let pos = 0;
  const take = (line) => {
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      malformed++;
      return false;
    }
    const m = o?.message;
    if (o?.type !== "assistant" || typeof m?.id !== "string" || !isMap2(m.usage) || typeof m.model !== "string" || m.model === "<synthetic>") return false;
    const t = Date.parse(o.timestamp);
    const timed = Number.isFinite(t);
    if (f.kind === "main" && timed) {
      if (t < ctx.created) return false;
      if (t > windowEnd) return true;
    }
    const u = m.usage;
    const cc = isMap2(u.cache_creation);
    const tokens = {
      input: num2(u.input_tokens),
      output: num2(u.output_tokens),
      cache_read: num2(u.cache_read_input_tokens),
      cache_write_5m: num2(cc ? u.cache_creation.ephemeral_5m_input_tokens : u.cache_creation_input_tokens),
      cache_write_1h: cc ? num2(u.cache_creation.ephemeral_1h_input_tokens) : 0
    };
    if (recs.has(m.id) && tokens.output < recs.get(m.id).tokens.output) return false;
    recs.set(m.id, {
      id: m.id,
      ts: timed ? new Date(t).toISOString() : null,
      session: f.session,
      agent_id: f.agent_id,
      agent: agent ? agent.agent ?? "unknown" : "orchestrator",
      stage: agent ? Number.isFinite(agent.first) ? ctx.stageAt(agent.first) : "unattributed" : timed ? ctx.stageAt(t) : "unattributed",
      model: m.model,
      speed: typeof u.speed === "string" ? u.speed : "standard",
      tokens,
      usd: null
    });
    added++;
    return false;
  };
  while (pos < end) {
    const nl = buf.indexOf(10, pos);
    const line = buf.toString("utf8", pos, nl).replace(/\r$/, "");
    if (line && take(line)) break;
    pos = nl + 1;
  }
  const offset = from + pos;
  return { added, bytes: buf.length, entry: { kind: f.kind, session: f.session, agent_id: f.agent_id, offset, size: total, head: headOf(f.path, offset), malformed } };
}
function summarize(run, ctx, recs, files) {
  const acc = () => ({ messages: 0, tokens: zero(), raw: null });
  const bump = (a, r, x) => {
    a.messages++;
    KINDS.forEach((k) => {
      a.tokens[k] += r.tokens[k];
    });
    if (x !== null) a.raw = (a.raw ?? 0) + x;
  };
  const fin = (a) => ({ messages: a.messages, tokens: a.tokens, usd: a.raw === null ? null : r62(a.raw) });
  const total = acc();
  const maps = { stage: {}, agent: {}, model: {}, bucket: {} };
  const unpriced = /* @__PURE__ */ new Set();
  for (const r of recs) {
    const long = isLong(r.tokens);
    const x = rawUsd(ctx.table, r.model, r.tokens, r.speed, long);
    if (x === null) unpriced.add(r.model);
    bump(total, r, x);
    bump(maps.stage[r.stage] ??= acc(), r, x);
    bump(maps.agent[r.agent] ??= acc(), r, x);
    bump(maps.model[r.model] ??= acc(), r, x);
    bump(maps.bucket[`${r.model}\0${r.speed}\0${long}`] ??= Object.assign(acc(), { model: r.model, speed: r.speed, long }), r, x);
  }
  const group = (m) => Object.fromEntries(Object.keys(m).sort().map((k) => [k, fin(m[k])]));
  const transcripts = Object.keys(files).length;
  const assumed = /* @__PURE__ */ new Set();
  for (const m of Object.keys(maps.model)) {
    const hit = lookup(ctx.table, m);
    if (hit?.entry.cache_read_assumed) assumed.add(`${hit.id}.cache_read`);
  }
  const t = fin(total);
  return {
    version: 1,
    run: run.id,
    generated: null,
    as_of: ctx.table.as_of,
    coverage: !transcripts ? "none" : ctx.sessionsMissing.length || ctx.agentsMissing.length ? "partial" : "full",
    transcripts,
    sessions_missing: ctx.sessionsMissing,
    agents_missing: ctx.agentsMissing,
    messages: t.messages,
    skipped_lines: { malformed: Object.values(files).reduce((n, f) => n + f.malformed, 0) },
    tokens: t.tokens,
    usd: !transcripts ? null : t.usd === null && !t.messages ? 0 : t.usd,
    unpriced: [...unpriced].sort(),
    assumed: [...assumed].sort(),
    problems: ctx.problems,
    by_stage: group(maps.stage),
    by_agent: group(maps.agent),
    by_model: group(maps.model),
    models: Object.keys(maps.bucket).sort().map((k) => ({ model: maps.bucket[k].model, speed: maps.bucket[k].speed, long: maps.bucket[k].long, ...fin(maps.bucket[k]) }))
  };
}
function refreshLocked(root, run, ctx, force) {
  const id = run.id;
  let st = loadState(root, id);
  let rebuild = force || !st;
  if (!rebuild) {
    const gone = new Set(vanished(st, ctx));
    rebuild = Object.entries(st.files).some(([p, e]) => !gone.has(p) && (size(p) < e.offset || headOf(p, e.offset) !== e.head));
  }
  if (rebuild) st = null;
  const map = new Map(st ? readRecords(root, id).map((r) => [r.id, r]) : []);
  const files = {};
  let bytes2 = 0;
  let added = 0;
  for (const f of ctx.files) {
    const prev = st?.files[f.path];
    if (prev && prev.size === size(f.path) && st.events_size === ctx.eventsSize) {
      files[f.path] = prev;
      continue;
    }
    const r = readFile(f, prev, ctx, map);
    files[f.path] = r.entry;
    bytes2 += r.bytes;
    added += r.added;
  }
  const missing = st ? vanished(st, ctx) : [];
  for (const p of missing) files[p] = st.files[p];
  const recs = [...map.values()].sort((a, b) => a.ts === b.ts ? a.id < b.id ? -1 : 1 : a.ts === null ? 1 : b.ts === null ? -1 : a.ts < b.ts ? -1 : 1);
  for (const r of recs) r.usd = messageUsd(ctx.table, r.model, r.tokens, r.speed);
  const summary = summarize(run, ctx, recs, files);
  let old = null;
  try {
    old = readSummary(root, id);
  } catch {
  }
  const result = (status, s, reason) => ({ status, ...reason && { reason }, run: id, messages: s.messages, coverage: s.coverage, usd: s.usd, bytes_read: bytes2, added });
  if (old && !force && rebuild && (summary.messages < old.messages || summary.transcripts < old.transcripts)) return result("kept", old, "downgrade");
  const recText = recs.map((r) => JSON.stringify(r) + "\n").join("");
  let wrote = false;
  if (text(at(root, id, "records.jsonl")) !== recText) {
    writeFile(at(root, id, "records.jsonl"), recText);
    wrote = true;
  }
  const same2 = old && JSON.stringify({ ...old, generated: null }) === JSON.stringify(summary);
  if (same2) summary.generated = old.generated;
  else {
    summary.generated = now();
    writeJson(at(root, id, "summary.json"), summary);
    wrote = true;
  }
  const next = JSON.stringify({ version: 1, price_hash: ctx.hash, events_size: ctx.eventsSize, records_bytes: Buffer.byteLength(recText), records: recs.length, files }, null, 2) + "\n";
  if (text(at(root, id, "state.json")) !== next) writeFile(at(root, id, "state.json"), next);
  return wrote ? result("updated", summary) : missing.length ? result("kept", summary, "missing_transcript") : result("unchanged", summary);
}
function refreshCost(root, runId, opts = {}) {
  const { claudeDir = process.env.CLAUDE_CONFIG_DIR || path7.join(os2.homedir(), ".claude"), force = false, waitMs = 0 } = opts;
  const run = loadRun(root, runId);
  const ctx = context(root, run, claudeDir);
  if (!force) {
    const quick = unchanged(root, run, ctx);
    if (quick) return quick;
  }
  const lock = acquire(costDir(root, run.id), waitMs);
  if (!lock) return { status: "busy", run: run.id, messages: null, coverage: null, usd: null, bytes_read: 0, added: 0 };
  try {
    return refreshLocked(root, run, ctx, force);
  } finally {
    release(lock);
  }
}

// core/factoryctl/lib/ledger.mjs
import fs8 from "node:fs";
import path8 from "node:path";
var SETTLED = ["done", "blocked", "failed"];
var r63 = (x) => Math.round(x * 1e6) / 1e6;
var ledgerPath = (root) => path8.join(root, ".factory", "ledger.jsonl");
function rawLedger(root) {
  try {
    return fs8.readFileSync(ledgerPath(root), "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return "";
    throw e;
  }
}
function readLedger(root) {
  const byRun = /* @__PURE__ */ new Map();
  let torn = 0;
  for (const text2 of rawLedger(root).split("\n")) {
    if (!text2.trim()) continue;
    let line = null;
    try {
      line = JSON.parse(text2);
    } catch {
    }
    if (typeof line?.run === "string") byRun.set(line.run, line);
    else torn++;
  }
  return { lines: [...byRun.values()], torn };
}
function append(root, line) {
  const text2 = rawLedger(root);
  fs8.mkdirSync(path8.dirname(ledgerPath(root)), { recursive: true });
  fs8.appendFileSync(ledgerPath(root), `${text2 && !text2.endsWith("\n") ? "\n" : ""}${JSON.stringify(line)}
`);
}
var usdMap = (groups) => Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.usd]));
function settleLedger(root, { backfill = false, claudeDir } = {}) {
  const out = { appended: [], skipped: [], errors: [] };
  const latest = new Map(readLedger(root).lines.map((l) => [l.run, l]));
  const refresh = (id) => refreshCost(root, id, { waitMs: 0, claudeDir });
  for (const run of listRuns(root).filter((r) => SETTLED.includes(r.status))) {
    try {
      const skip = (reason) => out.skipped.push({ run: run.id, reason });
      let refreshed = false;
      let summary = readSummary(root, run.id);
      if (!summary && backfill) {
        refresh(run.id);
        refreshed = true;
        summary = readSummary(root, run.id);
      }
      if (!summary) {
        skip("no_cost_data");
        continue;
      }
      const old = latest.get(run.id);
      const moved = !old || old.status !== run.status;
      if (!moved && !(summary.generated > old.summary_generated)) {
        skip("current");
        continue;
      }
      if (moved && !refreshed) {
        refresh(run.id);
        summary = readSummary(root, run.id) ?? summary;
      }
      const cur = readLedger(root).lines.find((l) => l.run === run.id);
      if (cur?.status === run.status && cur.summary_generated === summary.generated) {
        skip("current");
        continue;
      }
      append(root, {
        run: run.id,
        task: String(run.task ?? "").slice(0, 120),
        status: run.status,
        created: run.created,
        settled: now(),
        as_of: summary.as_of,
        coverage: summary.coverage,
        messages: summary.messages,
        usd: summary.usd,
        unpriced: summary.unpriced,
        tokens: summary.tokens,
        models: summary.models,
        by_stage: usdMap(summary.by_stage),
        by_agent: usdMap(summary.by_agent),
        summary_generated: summary.generated
      });
      out.appended.push(run.id);
    } catch (e) {
      out.errors.push({ run: run.id, message: e.message });
    }
  }
  return out;
}
function reportData(root, { since = null, reprice = false } = {}) {
  let cfg = {};
  const extra = [];
  try {
    cfg = loadConfig(root);
  } catch (e) {
    extra.push(`config could not be loaded: ${String(e.message).split("\n")[0]}`);
  }
  const { table, problems } = priceTable(cfg);
  problems.push(...extra);
  const live = /* @__PURE__ */ new Map();
  for (const run of listRuns(root).filter((r) => !SETTLED.includes(r.status))) {
    let s = null;
    try {
      s = readSummary(root, run.id);
    } catch {
    }
    if (s) live.set(run.id, { run: run.id, task: run.task ?? "", status: run.status, settled: false, created: run.created, coverage: s.coverage, messages: s.messages, usd: s.usd, unpriced: s.unpriced, as_of: s.as_of, tokens: s.tokens, models: s.models });
  }
  let rows = [...readLedger(root).lines.filter((l) => !live.has(l.run)).map((l) => ({ ...l, settled: true })), ...live.values()];
  const from = since === null ? null : Date.parse(since);
  if (from !== null) rows = rows.filter((r) => Date.parse(r.created) >= from);
  rows.sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  if (reprice) rows = repriceRows(rows, table).rows;
  const priced = rows.filter((r) => r.usd !== null);
  const assumed = /* @__PURE__ */ new Set();
  for (const r of rows) for (const b of r.models || []) {
    const hit = lookup(table, b.model);
    if (hit?.entry.cache_read_assumed) assumed.add(`${hit.id}.cache_read`);
  }
  const tokens = Object.fromEntries(KINDS.map((k) => [k, rows.reduce((n, r) => n + (r.tokens?.[k] || 0), 0)]));
  const keys = ["run", "task", "status", "settled", "created", "coverage", "messages", "usd", "unpriced", "as_of"];
  return {
    as_of: table.as_of,
    repriced: reprice,
    since,
    runs: rows.map((r) => ({ ...Object.fromEntries(keys.map((k) => [k, r[k]])), task: typeof r.task === "string" ? r.task : "" })),
    totals: {
      runs: rows.length,
      settled: rows.filter((r) => r.settled).length,
      unsettled: rows.filter((r) => !r.settled).length,
      messages: rows.reduce((n, r) => n + (r.messages || 0), 0),
      usd: r63(priced.reduce((n, r) => n + r.usd, 0)),
      tokens,
      runs_without_cost: rows.length - priced.length
    },
    unpriced: [...new Set(rows.flatMap((r) => r.unpriced || []))].sort(),
    assumed: [...assumed].sort(),
    problems
  };
}

// core/factoryctl/lib/quality.mjs
import fs10 from "node:fs";
import path10 from "node:path";

// core/factoryctl/lib/sandbox.mjs
import fs9 from "node:fs";
import path9 from "node:path";
import crypto4 from "node:crypto";
import { spawnSync as spawnSync2 } from "node:child_process";
var LOCKFILES = [
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "package.json",
  "requirements.txt",
  "poetry.lock",
  "uv.lock",
  "pyproject.toml",
  "go.sum",
  "go.mod",
  "Cargo.lock",
  "Cargo.toml",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "Gemfile.lock"
];
var dockerAvailable = () => spawnSync2("docker", ["info"], { stdio: "ignore", timeout: 15e3 }).status === 0;
function executionMode(cfg) {
  if (cfg.execution.mode === "host") return "host";
  if (dockerAvailable()) return "docker";
  if (cfg.execution.mode === "auto") return "host";
  return "unavailable";
}
var repoName = (root) => `${slugify(path9.basename(root), 30)}-${crypto4.createHash("sha256").update(root).digest("hex").slice(0, 6)}`;
function hashFiles(files) {
  const h = crypto4.createHash("sha256");
  for (const f of files) if (fs9.existsSync(f)) h.update(path9.basename(f)).update(fs9.readFileSync(f));
  return h.digest("hex").slice(0, 12);
}
var dockerfile = (root) => path9.join(root, ".factory", "sandbox", "Dockerfile");
var composeFile = (root) => path9.join(root, ".factory", "sandbox", "compose.yaml");
var depsHash = (workdir) => hashFiles(LOCKFILES.map((f) => path9.join(workdir, f)));
var imageTag = (root, workdir) => `factory/${repoName(root)}:${hashFiles([dockerfile(root), ...LOCKFILES.map((f) => path9.join(workdir, f))])}`;
function logged(cmd, args, { log, cwd, timeoutMs, echo = true, env }) {
  if (log) fs9.mkdirSync(path9.dirname(log), { recursive: true });
  const fd = log ? fs9.openSync(log, "a") : null;
  if (fd) fs9.writeSync(fd, `
$ ${[cmd, ...args].join(" ")}
`);
  const res = spawnSync2(cmd, args, { cwd, env, encoding: "utf8", timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  const output = `${res.stdout || ""}${res.stderr || ""}`;
  if (fd) {
    fs9.writeSync(fd, output);
    fs9.closeSync(fd);
  }
  if (echo && output) process.stdout.write(output.length > 2e4 ? `\u2026(truncated, full log: ${log})
${output.slice(-2e4)}` : output);
  const timedOut = res.error?.code === "ETIMEDOUT";
  return { code: timedOut ? 124 : res.status ?? 1, output, timedOut };
}
function buildImage(root, workdir, { log } = {}) {
  if (!fs9.existsSync(dockerfile(root))) throw new FactoryError(`missing ${dockerfile(root)}; run /factory:init`, 2);
  const tag = imageTag(root, workdir);
  if (spawnSync2("docker", ["image", "inspect", tag], { stdio: "ignore" }).status === 0) return { tag, cached: true };
  const res = logged("docker", ["build", "-t", tag, "--label", `factory.repo=${repoName(root)}`, "-f", dockerfile(root), path9.dirname(dockerfile(root))], { log, echo: false });
  if (res.code !== 0) throw new FactoryError(`sandbox image build failed:
${res.output.slice(-4e3)}`, 2);
  return { tag, cached: false };
}
function volumeArgs(root, cfg, workdir) {
  const hash = depsHash(workdir);
  return (cfg.sandbox.cache_paths || []).flatMap((p) => ["-v", `factory-${repoName(root)}-${slugify(p)}-${hash}:${p}`]);
}
function dockerArgs(root, cfg, workdir, { network, runId, name }) {
  const env = Object.entries(cfg.sandbox.env || {}).flatMap(([k, v]) => ["-e", `${k}=${v}`]);
  return [
    "run",
    "--rm",
    "--name",
    name,
    "--label",
    `factory.repo=${repoName(root)}`,
    "--label",
    `factory.run=${runId || "none"}`,
    ...network ? [] : ["--network", "none"],
    "-v",
    `${workdir}:/workspace`,
    "-w",
    "/workspace",
    ...volumeArgs(root, cfg, workdir),
    ...env
  ];
}
function installDeps(root, cfg, workdir, { log, runId, force = false } = {}) {
  if (!cfg.sandbox.deps_command) return { skipped: true };
  const { tag } = buildImage(root, workdir, { log });
  const marker = path9.join(root, ".factory", "cache", `deps-${depsHash(workdir)}`);
  if (!force && fs9.existsSync(marker)) return { cached: true };
  const name = `factory-deps-${process.pid}-${Date.now()}`;
  const res = logged(
    "docker",
    [...dockerArgs(root, cfg, workdir, { network: true, runId, name }), tag, "sh", "-c", cfg.sandbox.deps_command],
    { log, echo: false, timeoutMs: cfg.limits.run_timeout_min * 6e4 }
  );
  if (res.code !== 0) throw new FactoryError(`dependency install failed:
${res.output.slice(-4e3)}`, 2);
  ignoreRuntime(root, "cache");
  fs9.mkdirSync(path9.dirname(marker), { recursive: true });
  fs9.writeFileSync(marker, (/* @__PURE__ */ new Date()).toISOString());
  return { cached: false };
}
function execute(root, cfg, command, { workdir, mode, runId, logName = "exec", echo = true }) {
  const log = runId ? path9.join(root, ".factory", "runs", runId, "logs", `${logName}.log`) : null;
  const timeoutMs = cfg.limits.run_timeout_min * 6e4;
  const started = Date.now();
  if (runId) addEvent(root, runId, "sandbox.start", { command, mode, log: logName });
  let res;
  if (mode === "host") {
    res = logged("sh", ["-c", command], { log, cwd: workdir, timeoutMs, echo });
  } else {
    const { tag } = buildImage(root, workdir, { log });
    installDeps(root, cfg, workdir, { log, runId });
    const name = `factory-run-${process.pid}-${Date.now()}`;
    const online = cfg.execution.network_during_tests === true;
    if (fs9.existsSync(composeFile(root))) {
      res = logged(
        "docker",
        [
          "compose",
          "-f",
          composeFile(root),
          "run",
          "--rm",
          "--name",
          name,
          "--label",
          `factory.run=${runId || "none"}`,
          "-v",
          `${workdir}:/workspace`,
          ...volumeArgs(root, cfg, workdir),
          "sandbox",
          "sh",
          "-c",
          command
        ],
        { log, timeoutMs, echo, env: { ...process.env, FACTORY_IMAGE: tag, FACTORY_WORKDIR: workdir } }
      );
    } else {
      res = logged("docker", [...dockerArgs(root, cfg, workdir, { network: online, runId, name }), tag, "sh", "-c", command], { log, timeoutMs, echo });
    }
    if (res.timedOut) spawnSync2("docker", ["rm", "-f", name], { stdio: "ignore" });
  }
  if (runId) addEvent(root, runId, "sandbox.end", { command, mode, exit: res.code, ms: Date.now() - started, log: logName });
  return res;
}
function containers(root) {
  const res = spawnSync2("docker", ["ps", "--filter", `label=factory.repo=${repoName(root)}`, "--format", "{{json .}}"], { encoding: "utf8", timeout: 1e4 });
  if (res.status !== 0) return [];
  return res.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l));
}
function clean(root, keep = 3) {
  const list = (args) => (spawnSync2("docker", args, { encoding: "utf8" }).stdout || "").split("\n").filter(Boolean);
  const label2 = `label=factory.repo=${repoName(root)}`;
  const running = list(["ps", "-aq", "--filter", label2]);
  if (running.length) spawnSync2("docker", ["rm", "-f", ...running]);
  const images = list(["images", `factory/${repoName(root)}`, "--format", "{{.Repository}}:{{.Tag}}"]).slice(keep);
  if (images.length) spawnSync2("docker", ["rmi", ...images]);
  return { containers: running.length, images: images.length };
}
var isTestFile = (file, cfg) => matchAny(file, cfg.paths.tests);

// core/factoryctl/lib/quality.mjs
var workdirOf = (root, run) => run?.worktree && fs10.existsSync(run.worktree) ? run.worktree : root;
function verdictLine(r) {
  const list = (a) => a.length ? a.join(",") : "none";
  return `FACTORY_GATES: level=${r.level} status=${r.status} passed=${r.passed.length} failed=${r.failed.length} failing=${list(r.failed)} skipped=${list(r.skipped)} misconfigured=${list(r.misconfigured)} exec=${r.exec}`;
}
function runGates(root, level, run = null, { echo = true } = {}) {
  const detached = !!run && isFinished(run) && changedPolicy(root, run).length > 0;
  if (run && !detached) checkPolicy(root, run);
  const cfg = loadConfig(root);
  if (!["fast", "full", "deep"].includes(level)) throw new FactoryError("level must be fast, full or deep");
  const workdir = workdirOf(root, run);
  const mode = executionMode(cfg);
  const result = { level, passed: [], failed: [], skipped: [], misconfigured: [], exec: mode, ts: now() };
  for (const name of cfg.gates[level]) {
    const command = cfg.gates.commands?.[name];
    const required = cfg.gates.required.includes(name);
    if (!command) (required ? result.misconfigured : result.skipped).push(name);
    else if (mode === "unavailable") result.misconfigured.push(name);
    else {
      if (echo) console.log(`--- gate ${name}: ${command}`);
      let code;
      try {
        code = execute(root, cfg, command, { workdir, mode, runId: run?.id, logName: `gate-${name}`, echo }).code;
      } catch (e) {
        if (echo) console.log(e.message);
        result.misconfigured.push(name);
        continue;
      }
      (code === 0 ? result.passed : code === 126 || code === 127 ? result.misconfigured : result.failed).push(name);
    }
  }
  if (level !== "fast") {
    for (const name of cfg.gates.required) if (!cfg.gates[level].includes(name)) result.misconfigured.push(name);
  }
  if (!result.passed.length && !result.failed.length && !result.misconfigured.length) result.misconfigured.push("no-gates");
  result.status = result.misconfigured.length ? "MISCONFIGURED" : result.failed.length ? "RED" : "GREEN";
  result.line = verdictLine(result);
  if (run && !detached) {
    reloadForEvidence(root, run);
    const dir = path10.join(runDir(root, run.id), "gates");
    const n = fs10.existsSync(dir) ? fs10.readdirSync(dir).filter((f) => f.startsWith(`${level}-`)).length + 1 : 1;
    const during = run.stages.find((s) => s.status === "running")?.id;
    writeJson(path10.join(dir, `${level}-${n}.json`), { ...result, stage: during, slice: run.slice });
    addEvent(root, run.id, "gates.result", { line: result.line, status: result.status }, { stage: during });
    if (level !== "fast") run.gate = { status: result.status, level, line: result.line, tree: fingerprint(root, run) };
    saveRun(root, run);
    const stage = run.stages.find((s) => s.status === "running");
    if (result.status === "MISCONFIGURED" && cfg.stop_conditions.includes("gate_misconfigured")) {
      block(root, run, `gate_misconfigured: ${result.misconfigured.join(", ")}${mode === "unavailable" ? " (Docker unavailable)" : ""}`);
    } else if (result.status === "RED" && (stage?.id === "implement" || stage?.id === "revise") && level !== "fast") {
      stage.red += 1;
      saveRun(root, run);
      const max = stage.loop?.max_iterations ?? 4;
      if (stage.red >= max && cfg.stop_conditions.includes("max_iterations_exceeded"))
        block(root, run, `max_iterations_exceeded: gates RED ${stage.red} times in implement`);
    }
  }
  return result;
}
function revertCheck(root, run) {
  checkPolicy(root, run);
  const cfg = loadConfig(root);
  if (!run.worktree) throw new FactoryError("this run has no worktree yet");
  const changed = changedFiles(root, run);
  const tests = changed.filter((f) => isTestFile(f, cfg) && fs10.existsSync(path10.join(run.worktree, f)));
  const code = changed.filter((f) => !isTestFile(f, cfg));
  const done = (result, detail2) => {
    reloadForEvidence(root, run);
    run.revert_check = { result, detail: detail2, tests, ts: now(), tree: fingerprint(root, run) };
    saveRun(root, run);
    addEvent(root, run.id, "revert_check", run.revert_check);
    return run.revert_check;
  };
  if (!tests.length) return done(code.length ? "FAIL" : "N/A", code.length ? "code changed but no test file changed" : "no changes");
  const command = cfg.gates.commands?.test;
  const mode = executionMode(cfg);
  if (!command || mode === "unavailable") return done("MISCONFIGURED", "no test command or Docker unavailable");
  const scratch = path10.join(root, ".factory", "worktrees", `${run.id}-revert`);
  git(root, ["worktree", "remove", "--force", scratch], { allowFail: true });
  ignoreRuntime(root, "worktrees");
  git(root, ["worktree", "add", "--detach", scratch, run.base]);
  try {
    for (const f of tests) {
      fs10.mkdirSync(path10.dirname(path10.join(scratch, f)), { recursive: true });
      fs10.copyFileSync(path10.join(run.worktree, f), path10.join(scratch, f));
    }
    const res = execute(root, cfg, command, { workdir: scratch, mode, runId: run.id, logName: "revert-check", echo: false });
    if (res.code === 126 || res.code === 127) return done("MISCONFIGURED", `test command exited ${res.code}`);
    return res.code === 0 ? done("FAIL", "tests still pass without the change, so they do not test it") : done("PASS", `tests fail without the change (exit ${res.code})`);
  } finally {
    git(root, ["worktree", "remove", "--force", scratch], { allowFail: true });
  }
}
function recordVerdict(root, run, stageId, verdict, findings) {
  reloadForEvidence(root, run);
  refuseOvertakenReview(run, stageId);
  const stage = run.stages.find((s) => s.id === stageId);
  if (!stage) throw new FactoryError(`unknown stage ${stageId}`);
  if (!["ACCEPT", "REJECT"].includes(verdict)) throw new FactoryError("verdict must be ACCEPT or REJECT");
  const tree = fingerprint(root, run);
  if (verdict === "ACCEPT" && stageId === "verify") {
    if (run.gate?.status !== "GREEN") throw new FactoryError("cannot ACCEPT while the last full gate run is not GREEN", 2);
    if (run.revert_check?.result !== "PASS" && run.revert_check?.result !== "N/A")
      throw new FactoryError("cannot ACCEPT without a passing revert-check", 2);
    if ((run.gate.tree ?? null) !== tree || (run.revert_check.tree ?? null) !== tree)
      throw new FactoryError("cannot ACCEPT: files changed after the gates or the revert-check; run both again", 2);
  }
  stage.verdict = { verdict, findings, ts: now(), tree };
  writeJson(path10.join(runDir(root, run.id), `${stageId}.json`), stage.verdict);
  saveRun(root, run);
  addEvent(root, run.id, "verdict", { verdict, findings, slice: run.slice }, { stage: stageId });
  return stage.verdict;
}

// core/factoryctl/lib/claim.mjs
import fs11 from "node:fs";
import path11 from "node:path";
function addAdr(root, run, worktree) {
  const adr = path11.join(runDir(root, run.id), "arch", "ADR.md");
  if (!run.arch_needed || !fs11.existsSync(adr)) return false;
  const local = modeOf(root) === "private";
  const folder = decisionsRel(root);
  const dir = path11.join(local ? root : worktree, folder);
  fs11.mkdirSync(dir, { recursive: true });
  let id = run.id;
  let name = `ADR-${run.id}.md`;
  if (isLegacy(root)) {
    const taken = fs11.readdirSync(dir).map((f) => Number(f.match(/^ADR-(\d+)/)?.[1] || 0));
    id = String(Math.max(0, ...taken) + 1).padStart(4, "0");
    name = `ADR-${id}-${slugify(run.task)}.md`;
  }
  const rel = path11.join(folder, name);
  const gate = readGate(root, run.id, "architect");
  let text2 = fs11.readFileSync(adr, "utf8");
  if (gate?.status === "approved") {
    const status = `## Status

Accepted: approved by a human on ${gate.decided.slice(0, 10)}.

`;
    text2 = text2.replace(/^## Status[ \t]*\n[\s\S]*?(?=^## |(?![\s\S]))/m, () => status);
  }
  fs11.writeFileSync(path11.join(dir, name), text2);
  if (local) {
    run.adr = path11.join(dir, name);
    return false;
  }
  git(worktree, ["add", "-f", rel]);
  git(worktree, ["commit", "-m", `docs: record architecture decision ADR-${id}`]);
  run.adr = rel;
  return true;
}
function claim(root, run) {
  if (run.worktree && fs11.existsSync(run.worktree)) return run;
  if (!run.base) throw new FactoryError("the repository needs at least one commit");
  const branch = run.issue ? `factory/${run.issue}` : `factory/${run.id}`;
  const worktree = path11.join(root, ".factory", "worktrees", run.id);
  if (git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], { allowFail: true }))
    throw new FactoryError(`branch ${branch} already exists; another run claimed this work`, 3);
  ignoreRuntime(root, "worktrees");
  git(root, ["worktree", "add", "-b", branch, worktree, run.base]);
  const remote = (git(root, ["remote"], { allowFail: true }) || "").split("\n").includes("origin");
  if (run.issue) {
    git(worktree, ["commit", "--allow-empty", "-m", `factory: claim #${run.issue} (${run.id})`]);
    if (remote && git(worktree, ["push", "-u", "origin", branch], { allowFail: true }) === null) {
      git(root, ["worktree", "remove", "--force", worktree], { allowFail: true });
      git(root, ["branch", "-D", branch], { allowFail: true });
      throw new FactoryError(`could not push ${branch}: another run holds the claim, or the push failed`, 3);
    }
    run.base = git(worktree, ["rev-parse", "HEAD"]);
  }
  if (addAdr(root, run, worktree)) run.base = git(worktree, ["rev-parse", "HEAD"]);
  run.branch = branch;
  run.worktree = worktree;
  saveRun(root, run);
  addEvent(root, run.id, "claimed", { branch, worktree });
  return run;
}
function revisePr(root, number, { unattended = false, beforeCreate = () => {
} } = {}) {
  const res = sh("gh", ["pr", "view", String(number), "--json", "url,title,body,headRefName,baseRefName,isCrossRepository"], { cwd: root });
  if (res.status !== 0) throw new FactoryError(`cannot read PR ${number}: ${res.stderr?.trim() || res.error?.message}`);
  const pr = JSON.parse(res.stdout);
  if (pr.isCrossRepository || !pr.headRefName.startsWith("factory/"))
    throw new FactoryError("only factory/ branches in this repository can be revised");
  let run = listRuns(root).find((r) => r.pr === pr.url);
  if (run) setCurrent(root, run.id);
  else {
    beforeCreate();
    run = newRun(root, { task: pr.title, unattended });
    git(root, ["fetch", "origin", pr.baseRefName, pr.headRefName]);
    const worktree = path11.join(root, ".factory", "worktrees", run.id);
    ignoreRuntime(root, "worktrees");
    git(root, ["worktree", "add", "-B", pr.headRefName, worktree, `origin/${pr.headRefName}`]);
    Object.assign(run, {
      pr: pr.url,
      branch: pr.headRefName,
      worktree,
      base: git(worktree, ["merge-base", "HEAD", `origin/${pr.baseRefName}`])
    });
    for (const stage of run.stages) if (!stage.trigger) stage.status = "ok";
    const spec = pr.body?.match(/<!-- factory-spec:begin -->([\s\S]*?)<!-- factory-spec:end -->/)?.[1];
    if (spec) writeFile(path11.join(runDir(root, run.id), "spec", "SPEC.md"), spec.trim() + "\n");
    saveRun(root, run);
    addEvent(root, run.id, "run.adopted", { pr: pr.url });
  }
  return trigger(root, run, "changes_requested");
}
function reviseLocal(root, id) {
  const run = loadRun(root, id);
  if (!run.pr?.startsWith("local:")) throw new FactoryError("this run has no local branch to revise; use revise --pr <number>");
  if (!run.worktree || !fs11.existsSync(run.worktree)) throw new FactoryError(`the worktree for ${id} is gone`);
  setCurrent(root, run.id);
  return trigger(root, run, "changes_requested");
}

// core/factoryctl/lib/hook.mjs
import fs13 from "node:fs";
import path13 from "node:path";

// core/factoryctl/lib/attribution.mjs
import fs12 from "node:fs";
import path12 from "node:path";
var ID2 = "[\\w.-]+";
var MARKER = new RegExp(`FACTORY_RUN=(${ID2})`);
var RUN_FLAG = new RegExp(`--run[ =](${ID2})`);
var WORKTREE = new RegExp(`\\.factory/worktrees/(${ID2}?)(?:-revert)?(?:/|$)`);
var filesOf = (root) => ({
  spawns: path12.join(root, ".factory", "spawns.jsonl"),
  agents: path12.join(root, ".factory", "agents.jsonl")
});
var bare = (type) => typeof type === "string" && type ? type.split(":").pop() : null;
var exists = (root, id) => !!id && fs12.existsSync(path12.join(root, ".factory", "runs", id, "run.json"));
function lines(file) {
  try {
    return fs12.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    }).filter(Boolean);
  } catch {
    return [];
  }
}
function append2(file, obj) {
  fs12.mkdirSync(path12.dirname(file), { recursive: true });
  fs12.appendFileSync(file, JSON.stringify(obj) + "\n");
}
function runInPrompt(prompt) {
  if (typeof prompt !== "string") return null;
  return prompt.match(MARKER)?.[1] ?? prompt.match(RUN_FLAG)?.[1] ?? null;
}
function spawnRun(root, prompt) {
  const run = runInPrompt(prompt);
  return exists(root, run) ? run : null;
}
function noteSpawn(root, { session, type, prompt }) {
  try {
    const run = runInPrompt(prompt);
    if (!exists(root, run)) return null;
    append2(filesOf(root).spawns, { ts: now(), session: session || null, type: bare(type), run });
    return run;
  } catch {
    return null;
  }
}
function claimSpawn(root, { session, type, agentId }) {
  try {
    if (!agentId) return null;
    const f = filesOf(root);
    const known = lines(f.agents).find((a) => a.agent_id === agentId);
    if (known) return known.run;
    const claimed = new Set(lines(f.agents).map((a) => a.spawn).filter(Boolean));
    const waiting = lines(f.spawns).filter((s) => !claimed.has(s.ts + s.run) && (s.session ?? null) === (session ?? null) && (s.type ?? null) === bare(type));
    const spawn3 = waiting[0];
    if (!spawn3) return null;
    append2(f.agents, { ts: now(), agent_id: agentId, run: spawn3.run, spawn: spawn3.ts + spawn3.run });
    return spawn3.run;
  } catch {
    return null;
  }
}
function runOfAgent(root, agentId) {
  try {
    return agentId ? lines(filesOf(root).agents).find((a) => a.agent_id === agentId)?.run ?? null : null;
  } catch {
    return null;
  }
}
function runOfPath(root, p) {
  if (typeof p !== "string" || !p) return null;
  const rel = path12.isAbsolute(p) ? path12.relative(root, p) : p;
  const id = rel.split(path12.sep).join("/").match(WORKTREE)?.[1];
  return exists(root, id) ? id : null;
}
function resolveRun(root, event, payload, parts) {
  try {
    const { command, file, cwd } = parts || {};
    payload = payload || {};
    if (command && /factoryctl/.test(command)) {
      const flagged = command.match(RUN_FLAG)?.[1];
      if (exists(root, flagged)) return flagged;
    }
    const agentId = payload.agent_id;
    if (event === "SubagentStart") {
      const claimed = claimSpawn(root, { session: payload.session_id, type: payload.agent_type, agentId });
      if (claimed) return claimed;
    }
    const mapped = runOfAgent(root, agentId);
    if (mapped && exists(root, mapped)) return mapped;
    return runOfPath(root, file) || runOfPath(root, cwd) || null;
  } catch {
    return null;
  }
}

// core/factoryctl/lib/hook.mjs
var PROTECTED = [...HUMAN_OWNED, ".factory/current"];
var STATE_FILES = /\.factory\/runs\/[^\s'"]*(run\.json|events\.jsonl|gates\/|verify\.json|critique\.json|\/policy(\/|$))/;
var HARMLESS_REDIRECT = /(?:\d|&)?>>?\s*(?:&\d|\/dev\/null)/g;
var COPIER = /(^|\/)(cp|mv|install|ln|rsync)$/;
var POLICY_NAMES = ["CHARTER.md", "factory.yaml", ".gitignore", "current"];
var POLICY_FOLDER = /^(\.factory\/worktrees\/[^/]+\/)?(\.factory|docs(\/factory)?)$/;
function copyTargets(segment, cwd) {
  const words = segment.replace(/\d?>>?\s*\S+|<\s*\S+/g, " ").split(/\s+/).map((w) => w.replace(/["']/g, "").replace(/^\{\}$/, "*").replace(/^[\\({`$]+|[)}`&]+$/g, "")).filter(Boolean);
  const at2 = words.findIndex((w) => COPIER.test(w));
  if (at2 < 0) return [];
  const verb = words[at2].match(COPIER)[2];
  const sources = [];
  let target;
  for (let i = at2 + 1; i < words.length; i++) {
    const flag = verb !== "rsync" && words[i].match(/^(?:--target-directory(?:=|$)|-[a-zA-Z]*?t)(.*)$/);
    if (flag) target = flag[1] || words[++i];
    else if (!words[i].startsWith("-")) sources.push(words[i]);
  }
  if (target === void 0) {
    if (sources.length < 2) return [];
    target = sources.pop();
  }
  const inside = cwd && path13.isAbsolute(target) ? path13.relative(cwd, target) : null;
  const dest = path13.posix.normalize(inside === null || inside.startsWith("..") ? target : inside || ".").replace(/(.)\/+$/, "$1");
  const out = [dest];
  for (const source of sources.length ? sources : ["*"]) {
    const name = /\/\.$/.test(source) ? "." : path13.posix.basename(source);
    const glob = /[*?[]/.test(name);
    if (glob || name === "." || (verb === "cp" || verb === "rsync") && source.endsWith("/")) {
      const pattern = glob ? globToRegExp(name.replace(/\[[^\]]*\]/g, "?")) : null;
      out.push(...POLICY_NAMES.filter((n) => !pattern || pattern.test(n)).map((n) => path13.posix.join(dest, n)));
      continue;
    }
    const joined = path13.posix.join(dest, name);
    out.push(joined);
    if (POLICY_FOLDER.test(joined)) out.push(...[...POLICY_NAMES, "factory/CHARTER.md"].map((n) => path13.posix.join(joined, n)));
  }
  return out;
}
function writesTo(segment, test, cwd) {
  const s = segment.replace(HARMLESS_REDIRECT, " ");
  const redirected = [...s.matchAll(/>>?\s*["']?([^\s"'<>;&|()]+)/g)].map((m) => m[1]);
  if (redirected.some(test) || copyTargets(s, cwd).some(test)) return true;
  const words = s.split(/\s+/).map((w) => w.replace(/^["']+|["']+$/g, "")).filter(Boolean);
  if (/\b(tee|mv|rm|truncate|dd|writeFile\w*)\b/.test(s) || /\bsed\b.*\s(-i|--in-place)/.test(s)) return words.some(test);
  return false;
}
var WHOLE_FACTORY = /(^|\/)\.factory(\*|\/\.?\*+|\/\.)?$/;
function removesFactory(segment) {
  const words = segment.replace(HARMLESS_REDIRECT, " ").split(/\s+/).map((w) => w.replace(/["']/g, "").replace(/^[\\({`$]+|[)}`&]+$/g, "").replace(/\/+$/, "")).filter(Boolean);
  const at2 = words.findIndex((w) => /(^|\/)(rm|mv)$/.test(w));
  if (at2 < 0) return false;
  const rest = words.slice(at2 + 1);
  const moves = words[at2].endsWith("mv");
  const into = moves ? rest.findIndex((w) => /^(-[a-zA-Z]*t|--target-directory)$/.test(w)) : -1;
  const named = moves && rest.some((w) => /^(-[a-zA-Z]*t|--target-directory)/.test(w));
  const args = rest.filter((w, i) => !w.startsWith("-") && !(into >= 0 && i === into + 1));
  return (moves && !named ? args.slice(0, -1) : args).some((w) => WHOLE_FACTORY.test(w));
}
function cleansIgnored(segment) {
  const rest = segment.match(/\bgit(?:\s+(?:-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|--?[\w-]+(?:=\S+)?))*\s+clean\b(.*)$/)?.[1];
  if (rest === void 0) return false;
  const args = rest.split(/\s+/);
  const end = args.indexOf("--");
  return args.slice(0, end < 0 ? args.length : end).some((a) => /^["']?-[a-zA-Z]*[xX]/.test(a));
}
var IRREPLACEABLE = [
  { path: ".factory" },
  { path: ".factory/CHARTER.md" },
  { path: ".factory/factory.yaml" },
  { path: ".factory/.gitignore" },
  { path: ".factory/current" },
  { path: ".factory/decisions", tree: true },
  { path: ".factory/sandbox" },
  { path: ".factory/sandbox/Dockerfile" },
  { path: ".factory/sandbox/compose.yaml" },
  { path: "docs/factory" },
  { path: "docs/factory/CHARTER.md" },
  { path: "docs/factory/decisions", tree: true }
];
var REMOVER = /(^|\/)(rm|mv|rmdir|unlink|shred)$/;
function braces(word) {
  const group = word.match(/\{([^{}]*,[^{}]*)\}/);
  if (!group) return [word];
  return group[1].split(",").slice(0, 32).flatMap((part) => braces(word.slice(0, group.index) + part + word.slice(group.index + group[0].length)));
}
var segmentMatches = (pattern, name) => pattern === name || /[*?[]/.test(pattern) && (pattern.startsWith(".") || !name.startsWith(".")) && globToRegExp(pattern.replace(/\*+/g, "*").replace(/\[[^\]]*\]/g, "?")).test(name);
function policySegments(word, cwd) {
  const relative = cwd && path13.isAbsolute(word) ? path13.relative(cwd, word) : word;
  const parts = path13.posix.normalize(relative.startsWith("..") ? word : relative || ".").split("/").filter((p) => p && p !== ".");
  const at2 = parts.findIndex((p, i) => segmentMatches(p, ".factory") || p === "docs" && parts[i + 1] === "factory");
  return at2 < 0 ? null : parts.slice(at2);
}
var reaches = (segments) => IRREPLACEABLE.some(({ path: entry, tree }) => {
  const names = entry.split("/");
  if (tree ? segments.length < names.length : segments.length !== names.length) return false;
  if (segments.at(-1).endsWith(".factory-proposed")) return false;
  return names.every((name, i) => segmentMatches(segments[i], name));
});
function removesPolicy(segment, cwd) {
  const words = segment.replace(HARMLESS_REDIRECT, " ").split(/\s+/).map((w) => w.replace(/["']/g, "").replace(/^[\\(`$]+|[)`&]+$/g, "")).filter(Boolean);
  const find = words.findIndex((w) => /(^|\/)find$/.test(w));
  if (find >= 0 && words.some((w, i) => w === "-delete" || /^-(exec|ok)/.test(w) && REMOVER.test(words[i + 1] || ""))) {
    const rest2 = words.slice(find + 1);
    const end = rest2.findIndex((w) => /^[-!(]/.test(w) || w === "");
    return rest2.slice(0, end < 0 ? rest2.length : end).flatMap(braces).some((root) => {
      const segments = policySegments(root, cwd);
      return segments !== null && IRREPLACEABLE.some(({ path: entry, tree }) => {
        const names = entry.split("/");
        return (tree || segments.length <= names.length) && segments.slice(0, names.length).every((s, i) => segmentMatches(s, names[i]));
      });
    });
  }
  const at2 = words.findIndex((w) => REMOVER.test(w));
  if (at2 < 0) return false;
  const rest = words.slice(at2 + 1);
  const moves = words[at2].endsWith("mv");
  const into = moves ? rest.findIndex((w) => /^(-[a-zA-Z]*t|--target-directory)$/.test(w)) : -1;
  const named = moves && rest.some((w) => /^(-[a-zA-Z]*t|--target-directory)/.test(w));
  const args = rest.filter((w, i) => !w.startsWith("-") && !(into >= 0 && i === into + 1));
  return (moves && !named ? args.slice(0, -1) : args).flatMap(braces).some((word) => {
    const segments = policySegments(word, cwd);
    return segments !== null && reaches(segments);
  });
}
var defaultBranches = (cwd) => {
  const head = git(cwd, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], { allowFail: true });
  return [...new Set(["main", "master", head?.replace(/^origin\//, "")].filter(Boolean))];
};
function guardCommand(command, { cwd } = {}) {
  const segments = command.split(/&&|\|\||;|\n|\|/).map((s) => s.trim()).filter(Boolean);
  const current = () => git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"], { allowFail: true });
  for (const seg of segments) {
    if (/\bgh\s+pr\s+(merge|ready)\b/.test(seg) || /\bgh\s+pr\s+review\b.*--approve/.test(seg))
      return "the factory never merges, approves or readies a PR; a human does that";
    if (/\bgh\s+api\b.*\/merge\b/.test(seg)) return "the factory never merges a PR";
    const push = seg.match(/\bgit\b.*?\bpush\b(.*)$/);
    if (push) {
      const args = push[1].split(/\s+/).filter(Boolean);
      if (args.some((a) => /^(-f|--force|--force-with-lease.*|--mirror|--delete)$/.test(a) || a.startsWith("+")))
        return "force pushes and remote deletes are not allowed";
      const refs = args.filter((a) => !a.startsWith("-")).slice(1);
      const targets = refs.length ? refs.map((r) => r.split(":").pop().replace(/^refs\/heads\//, "")) : [current()];
      if (targets.some((t) => defaultBranches(cwd).includes(t === "HEAD" ? current() : t))) return "pushing to the default branch is not allowed";
    }
    if (/\bgit\b(\s+-C\s+\S+)?\s+merge\b(?!-)/.test(seg) && !/--abort/.test(seg) && defaultBranches(cwd).includes(current()))
      return "merging into the default branch is not allowed";
    if (removesFactory(seg)) return "deleting .factory would remove the factory policy and run data; only a human may do that";
    if (cleansIgnored(seg)) return "git clean with -x or -X would delete ignored factory files; only a human may do that";
    if (writesTo(seg, (w) => PROTECTED.some((p) => w.includes(p)), cwd)) return "the charter and factory config are human-owned";
    if (writesTo(seg, (w) => STATE_FILES.test(w), cwd)) return "run state is changed only through factoryctl";
    if (removesPolicy(seg, cwd)) return "that would delete or move factory policy or decision files, which may have no other copy; only a human may do that";
  }
  return null;
}
function aiTrailer(command) {
  if (!/\bgit\b[^\n]*\bcommit\b|\bgh\s+pr\s+(create|edit)\b/.test(command)) return false;
  return /(^|\n)[ \t>"']*(co-authored-by:[^\n]*\b(claude|anthropic)\b|claude-session:)/i.test(command) || /generated with \[?claude code/i.test(command);
}
function humanDecision(command) {
  if (!/factoryctl/.test(command)) return null;
  const words = command.replace(/\s--run(=|\s+)[^\s;&|]+/g, "");
  if (/\bgate\s+decide\b[^;&|\n]*\bapprove\b/.test(words)) return "approve this gate";
  if (/\brun\s+retry\b/.test(words)) return "want to retry this blocked run";
  if (/\bpolicy\b[^;&|\n]*\baccept\b/.test(words)) return "accept the changed charter or config";
  if (/\brun\s+set\b[^;&|\n]*\bapproved_paths=/.test(words)) return "allow changes to these protected paths";
  return null;
}
function guardPath(file, root) {
  const rel = path13.relative(root, path13.resolve(root, file));
  const inRepo = rel.replace(/^\.factory\/worktrees\/[^/]+\//, "");
  if (PROTECTED.includes(inRepo)) return "the charter and factory config are human-owned";
  if (STATE_FILES.test(rel)) return "run state is changed only through factoryctl";
  return null;
}
var clip = (s, n = 200) => s && s.length > n ? `${s.slice(0, n)}\u2026` : s;
function agentModel(payload) {
  const { agent_transcript_path: own, transcript_path: session, agent_id: agent } = payload;
  const file = own || session && agent && path13.join(session.replace(/\.jsonl$/, ""), "subagents", `agent-${agent}.jsonl`);
  if (!file || !fs13.existsSync(file)) return void 0;
  const lines3 = fs13.readFileSync(file, "utf8").split("\n");
  for (let i = lines3.length - 1; i >= 0; i--) {
    if (!lines3[i].includes('"model":"claude-')) continue;
    try {
      const model = JSON.parse(lines3[i]).message?.model;
      if (typeof model === "string" && model.startsWith("claude-")) return model;
    } catch {
    }
  }
  return void 0;
}
function handleHook(event, payload, harness = "claude") {
  const cwd = payload.cwd && fs13.existsSync(payload.cwd) ? payload.cwd : payload.workspacePaths?.[0] || process.cwd();
  const ag = harness === "antigravity";
  const allow = { stdout: ag ? "{}" : "", stderr: "", code: 0 };
  const root = repoRoot(cwd);
  if (!guarded(root)) return allow;
  const tool = payload.tool_name || payload.toolCall?.name;
  const input = payload.tool_input || payload.toolCall?.args || {};
  const command = input.command || input.CommandLine;
  const file = input.file_path || input.notebook_path || input.TargetFile || input.AbsolutePath || input.path;
  const spawning = /^(Agent|Task)$/.test(tool || "");
  const named = spawning ? event === "PreToolUse" ? noteSpawn(root, { session: payload.session_id, type: input.subagent_type, prompt: input.prompt }) : spawnRun(root, input.prompt) : null;
  const id = named || resolveRun(root, event, payload, { command, file, cwd: payload.cwd }) || currentId(root);
  let run = null;
  try {
    if (id) run = loadRun(root, id);
  } catch {
  }
  if (event === "PreToolUse") {
    const shell = tool === "Bash" || tool === "run_command";
    let reason = null;
    if (shell && command) reason = guardCommand(command, { cwd: input.Cwd || cwd });
    else if (/^(Edit|Write|NotebookEdit|edit_file|write_file)$/.test(tool) && file) reason = guardPath(file, root);
    if (!reason && shell && command) {
      let cfg = null;
      try {
        cfg = loadConfig(root);
      } catch {
      }
      if (cfg?.git?.ai_trailers !== "allow" && aiTrailer(command)) reason = "commits and PR text are attributed to the human only: leave out the Claude trailer or footer (git.ai_trailers: allow changes this)";
      const gateCommands = Object.values(cfg?.gates.commands || {}).filter(Boolean);
      if (cfg?.execution.enforce && cfg.execution.mode !== "host" && !command.includes("factoryctl") && gateCommands.some((c) => command.trim().startsWith(c)))
        reason = "run tests in the sandbox: factoryctl sandbox exec -- <command>";
    }
    const decision = !reason && shell && command ? humanDecision(command) : null;
    if (decision && run?.unattended) reason = "an unattended run cannot make a decision that belongs to a human";
    else if (decision) {
      const why = `factory: confirm that YOU ${decision}`;
      return ag ? { stdout: JSON.stringify({ decision: "force_ask", reason: why }), stderr: "", code: 0 } : { stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: why } }), stderr: "", code: 0 };
    }
    if (reason) {
      if (run) addEvent(root, run.id, "guard.blocked", { tool, command: clip(command), file, reason });
      return ag ? { stdout: JSON.stringify({ decision: "deny", reason: `factory: ${reason}` }), stderr: "", code: 0 } : { stdout: "", stderr: `factory: ${reason}`, code: 2 };
    }
  }
  if (run && !["done", "failed"].includes(run.status)) {
    addEvent(
      root,
      run.id,
      `hook.${event}`,
      { tool, command: clip(command), file, description: clip(input.description), session: payload.session_id || payload.conversationId },
      { agent: payload.agent_type || void 0, agent_id: payload.agent_id || void 0, model: payload.modelName || (event === "SubagentStop" ? agentModel(payload) : void 0) }
    );
  }
  if (event === "SessionStart" && !ag && isSetUp(root) && modeOf(root) === "private") {
    let tier = "greenfield";
    try {
      ({ tier } = loadConfig(root));
    } catch {
    }
    const context2 = { hookEventName: "SessionStart", additionalContext: agentsSection(root, tier, { absolute: true }) };
    return { stdout: JSON.stringify({ hookSpecificOutput: context2 }), stderr: "", code: 0 };
  }
  return allow;
}

// core/factoryctl/lib/init.mjs
var import_yaml2 = __toESM(require_dist(), 1);
import fs14 from "node:fs";
import path14 from "node:path";
var has2 = (root, f) => fs14.existsSync(path14.join(root, f));
var read = (root, f) => has2(root, f) ? fs14.readFileSync(path14.join(root, f), "utf8") : "";
var LABELS = ["triage", "ready-to-implement", "ready-to-spec", "needs-info", "in-progress", "awaiting-review"];
function nodeProfile(root) {
  const pkg = readJson(path14.join(root, "package.json"), {});
  const s = pkg.scripts || {};
  const pm = has2(root, "pnpm-lock.yaml") ? "pnpm" : has2(root, "yarn.lock") ? "yarn" : "npm";
  const run = (name) => s[name] ? `${pm} run ${name}` : "";
  const install = pm === "npm" ? has2(root, "package-lock.json") ? "npm ci" : "npm install --no-package-lock" : `corepack enable && ${pm} install --frozen-lockfile`;
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length;
  return {
    stack: "node",
    package_manager: pm,
    commands: {
      types: run("typecheck") || run("types") || (has2(root, "tsconfig.json") ? "npx --no-install tsc --noEmit" : ""),
      lint: run("lint"),
      test: s.test ? `${pm} test` : "",
      build: run("build"),
      audit: has2(root, "package-lock.json") ? "npm audit --audit-level=high" : ""
    },
    sandbox: { deps_command: deps ? install : "", cache_paths: deps ? ["/workspace/node_modules", "/root/.npm"] : [], env: {} }
  };
}
function pythonProfile(root) {
  const text2 = read(root, "pyproject.toml") + read(root, "requirements.txt") + read(root, "requirements-dev.txt");
  const reqs = ["requirements.txt", "requirements-dev.txt"].filter((f) => has2(root, f)).map((f) => `-r ${f}`);
  const what = reqs.length ? reqs.join(" ") : has2(root, "pyproject.toml") ? "." : "";
  return {
    stack: "python",
    package_manager: "pip",
    commands: {
      types: /\bmypy\b/.test(text2) ? "mypy ." : /\bpyright\b/.test(text2) ? "pyright" : "",
      lint: /\bruff\b/.test(text2) ? "ruff check ." : /\bflake8\b/.test(text2) ? "flake8" : "",
      test: /\bpytest\b/.test(text2) || has2(root, "pytest.ini") ? "pytest -q" : "python -m unittest -q",
      build: "",
      audit: ""
    },
    sandbox: {
      deps_command: what ? `python -m venv /deps/venv && /deps/venv/bin/pip install ${what}` : "",
      cache_paths: what ? ["/deps", "/root/.cache/pip"] : [],
      env: what ? { PATH: "/deps/venv/bin:/usr/local/bin:/usr/bin:/bin" } : {}
    }
  };
}
var PROFILES = {
  go: () => ({
    stack: "go",
    package_manager: "go",
    commands: { types: "go build ./...", lint: "go vet ./...", test: "go test ./...", build: "go build ./...", audit: "" },
    sandbox: { deps_command: "go mod download", cache_paths: ["/go/pkg/mod", "/root/.cache/go-build"], env: {} }
  }),
  rust: () => ({
    stack: "rust",
    package_manager: "cargo",
    commands: { types: "cargo check --all-targets --offline", lint: "cargo clippy --offline -- -D warnings", test: "cargo test --offline", build: "cargo build --offline", audit: "" },
    sandbox: { deps_command: "cargo fetch", cache_paths: ["/usr/local/cargo/registry", "/workspace/target"], env: {} }
  }),
  java: (root) => {
    const maven = has2(root, "pom.xml");
    const gradle = has2(root, "gradlew") ? "./gradlew" : "gradle";
    return {
      stack: "java",
      package_manager: maven ? "maven" : "gradle",
      commands: maven ? { types: "mvn -o -q compile", lint: "", test: "mvn -o -q test", build: "mvn -o -q package -DskipTests", audit: "" } : { types: `${gradle} --offline compileJava`, lint: "", test: `${gradle} --offline test`, build: `${gradle} --offline assemble`, audit: "" },
      sandbox: {
        deps_command: maven ? "mvn -q dependency:go-offline" : `${gradle} dependencies`,
        cache_paths: maven ? ["/root/.m2"] : ["/root/.gradle"],
        env: {}
      }
    };
  }
};
function scan(root) {
  let profile;
  if (has2(root, "package.json")) profile = nodeProfile(root);
  else if (has2(root, "pyproject.toml") || has2(root, "requirements.txt") || has2(root, "setup.py")) profile = pythonProfile(root);
  else if (has2(root, "go.mod")) profile = PROFILES.go();
  else if (has2(root, "Cargo.toml")) profile = PROFILES.rust();
  else if (["pom.xml", "build.gradle", "build.gradle.kts"].some((f) => has2(root, f))) profile = PROFILES.java(root);
  else profile = { stack: "generic", package_manager: null, commands: { types: "", lint: "", test: has2(root, "Makefile") ? "make test" : "", build: "", audit: "" }, sandbox: { deps_command: "", cache_paths: [], env: {} } };
  const workflows = path14.join(root, ".github", "workflows");
  const required = ["types", "test"].filter((g) => profile.commands[g]);
  return {
    ...profile,
    required: required.includes("test") ? required : [...required, "test"],
    is_git: git(root, ["rev-parse", "--is-inside-work-tree"], { allowFail: true }) === "true",
    has_commit: git(root, ["rev-parse", "HEAD"], { allowFail: true }) !== null,
    remote: git(root, ["remote", "get-url", "origin"], { allowFail: true }),
    gh_authenticated: sh("gh", ["auth", "status"], { timeout: 15e3 }).status === 0,
    docker_available: dockerAvailable(),
    ci_files: fs14.existsSync(workflows) ? fs14.readdirSync(workflows) : [],
    existing: ["AGENTS.md", "CLAUDE.md", CHARTER, LEGACY_CHARTER, CONFIG, ".claude/settings.json", LOCAL_SETTINGS].filter((f) => has2(root, f))
  };
}
var template = (name) => fs14.readFileSync(path14.join(assetDir("templates"), name), "utf8");
var fill = (text2, vars) => text2.replace(/\{\{(\w+)\}\}/g, (_, k) => k in vars ? vars[k] : `{{${k}}}`);
var bullets = (list, empty) => list?.length ? list.map((x) => `- \`${x}\``).join("\n") : empty;
var BEGIN = "<!-- factory:begin -->";
var END = "<!-- factory:end -->";
function createOrPropose(root, rel, content, report) {
  const file = path14.join(root, rel);
  if (!fs14.existsSync(file)) {
    writeFile(file, content);
    report.created.push(rel);
  } else if (fs14.readFileSync(file, "utf8") === content) report.unchanged.push(rel);
  else {
    writeFile(`${file}.factory-proposed`, content);
    report.proposed.push(`${rel}.factory-proposed`);
  }
}
function upsertBlock(root, rel, block2, report) {
  const file = path14.join(root, rel);
  const old = read(root, rel);
  const wrapped = `${BEGIN}
${block2.trim()}
${END}`;
  const next = old.includes(BEGIN) ? old.replace(new RegExp(`${BEGIN}[\\s\\S]*?${END}`), () => wrapped) : `${old}${old && !old.endsWith("\n") ? "\n" : ""}${old ? "\n" : ""}${wrapped}
`;
  if (next === old) return report.unchanged.push(rel);
  writeFile(file, next);
  report[old ? "updated" : "created"].push(rel);
}
function appendLines(root, rel, lines3, report) {
  const old = read(root, rel);
  const missing = lines3.filter((l) => !old.split("\n").includes(l));
  if (!missing.length) return report.unchanged.push(rel);
  writeFile(path14.join(root, rel), `${old}${old && !old.endsWith("\n") ? "\n" : ""}${missing.join("\n")}
`);
  report[old ? "updated" : "created"].push(rel);
}
function claudeSettings(root, rel, report) {
  const settings2 = readJson(path14.join(root, rel), {});
  const deny = [`Edit(${charterRel(root)})`, `Edit(${CONFIG})`, "Bash(gh pr merge:*)"];
  const existing = settings2.permissions?.deny || [];
  const missing = deny.filter((d) => !existing.includes(d));
  if (!missing.length) return report.unchanged.push(rel);
  const created = !has2(root, rel);
  writeJson(path14.join(root, rel), { ...settings2, permissions: { ...settings2.permissions, deny: [...existing, ...missing] } });
  report[created ? "created" : "updated"].push(rel);
}
var LOCAL_SETTINGS = ".claude/settings.local.json";
function localSettings(root, report) {
  if (git(root, ["ls-files", "--error-unmatch", LOCAL_SETTINGS], { allowFail: true }) !== null) {
    report.notes.push(`${LOCAL_SETTINGS} is tracked by Git, so the safety rules were not added to it`);
    return;
  }
  if (git(root, ["check-ignore", "-q", LOCAL_SETTINGS], { allowFail: true }) === null) {
    const exclude = path14.resolve(root, git(root, ["rev-parse", "--git-path", "info/exclude"]));
    appendLines(root, path14.relative(root, exclude), [LOCAL_SETTINGS], report);
  }
  claudeSettings(root, LOCAL_SETTINGS, report);
}
var TEAM_IGNORE = [
  "# Factory: only the policy files are committed. Everything else here stays local.",
  "*",
  "!.gitignore",
  "!CHARTER.md",
  "!factory.yaml",
  "!decisions/",
  "!decisions/**",
  "!sandbox/",
  "!sandbox/**",
  "!ROUTINES.md",
  "!factory-headless.sh",
  ""
].join("\n");
var IGNORE_FILES = { private: "*\n", team: TEAM_IGNORE };
var UNFINISHED_IGNORE = `${TEAM_IGNORE}# init-mode team did not finish: run it again.
`;
function sharedFiles(root, tier, report) {
  upsertBlock(root, "AGENTS.md", agentsSection(root, tier), report);
  if (!/^@AGENTS\.md$/m.test(read(root, "CLAUDE.md"))) appendLines(root, "CLAUDE.md", ["@AGENTS.md"], report);
  claudeSettings(root, ".claude/settings.json", report);
}
var newReport = () => ({ created: [], updated: [], unchanged: [], proposed: [], notes: [] });
function chooseMode(root, existing, answers) {
  const asked = answers.mode;
  if (asked !== void 0 && !Object.keys(IGNORE_FILES).includes(asked)) throw new FactoryError("mode must be one of private, team");
  const mode = existing ? modeOf(root) : asked || "private";
  if (asked === "private" && mode === "team") throw new FactoryError("this repository is already set up in team mode; going back to private is manual");
  if (asked === "team" && mode === "private") throw new FactoryError("this repository is set up in private mode; run init-mode team");
  if (answers.unattended && mode === "private") throw new FactoryError(UNATTENDED_NEEDS_TEAM);
  return mode;
}
function writeIgnore(root, mode, existing, report) {
  const old = read(root, IGNORE);
  if (!existing && old !== IGNORE_FILES[mode] && Object.values(IGNORE_FILES).includes(old)) {
    writeFile(path14.join(root, IGNORE), IGNORE_FILES[mode]);
    report.updated.push(IGNORE);
  } else createOrPropose(root, IGNORE, IGNORE_FILES[mode], report);
}
function write(root, answers = {}) {
  const found = scan(root);
  if (!found.is_git) throw new FactoryError("not a git repository; run `git init` and make a first commit");
  const tier = answers.tier || "greenfield";
  if (!TIERS.includes(tier)) throw new FactoryError(`tier must be one of ${TIERS.join(", ")}`);
  const commands = { ...found.commands, ...answers.commands };
  const required = answers.required || found.required;
  const paths = {
    protected: answers.protected_paths || [],
    load_bearing: answers.load_bearing_paths || []
  };
  const limit = answers.review_queue_max ?? 3;
  const execution = answers.execution_mode || "docker";
  const existing = isSetUp(root);
  const mode = chooseMode(root, existing, answers);
  const legacy = isLegacy(root);
  const report = newReport();
  const config = {
    version: 1,
    tier,
    execution: { mode: execution },
    limits: { review_queue_max: limit, ...answers.limits },
    paths: { ...paths, ...answers.test_paths ? { tests: answers.test_paths } : {} },
    gates: { required, commands },
    sandbox: found.sandbox,
    ...answers.stop_conditions ? { stop_conditions: answers.stop_conditions } : {},
    ...answers.architecture === "never" ? { pipeline: [{ id: "triage", skill: "triage" }, { id: "architect", skill: "architect", enabled: false }] } : {}
  };
  const header = "# Factory configuration for this repository. Human-owned: agents do not edit it.\n# Only overrides are needed; see the plugin docs/CONFIG.md for every key.\n";
  if (!legacy) writeIgnore(root, mode, existing, report);
  createOrPropose(root, CONFIG, header + import_yaml2.default.stringify(config), report);
  createOrPropose(root, charterRel(root), fill(template("CHARTER.md"), {
    tier,
    purpose: answers.purpose || "TODO: one paragraph on what this repository is for.",
    protected: bullets(paths.protected, "- None listed."),
    load_bearing: bullets(paths.load_bearing, "- None listed."),
    required: required.join(", "),
    test_condition: answers.test_condition || "Every behaviour in the spec has a test that fails without the change.",
    stop_condition: answers.stop_condition || "Stop and ask when the task is ambiguous or the charter does not cover it.",
    review_queue_max: String(limit)
  }), report);
  createOrPropose(root, ".factory/sandbox/Dockerfile", template(`sandbox/${found.stack}.Dockerfile`), report);
  createOrPropose(root, ".factory/sandbox/compose.yaml.example", template("sandbox/compose.yaml"), report);
  if (!(legacy && mode === "private")) createOrPropose(root, `${decisionsRel(root)}/.gitkeep`, "", report);
  ignoreRuntime(root, "runs", "worktrees", "cache");
  if (mode === "private") localSettings(root, report);
  else {
    sharedFiles(root, tier, report);
    if (legacy) appendLines(root, ".gitignore", [".factory/runs/", ".factory/worktrees/", ".factory/cache/", ".factory/current", ".factory/dashboard.json", ".factory/ledger.jsonl", ".factory/spawns.jsonl", ".factory/agents.jsonl"], report);
    const hidden2 = hidingRule(root);
    if (hidden2) report.notes.push(`.factory is still ignored by ${hidden2}; remove that rule so the policy files can be committed`);
  }
  if (answers.unattended) {
    const script = legacy ? "scripts/factory-headless.sh" : ".factory/factory-headless.sh";
    for (const [src, dest] of [
      ["unattended/factory-triage.yml", ".github/workflows/factory-triage.yml"],
      ["unattended/factory-pr.yml", ".github/workflows/factory-pr.yml"],
      ["unattended/ROUTINES.md", legacy ? "docs/factory/ROUTINES.md" : ".factory/ROUTINES.md"],
      ["unattended/factory-headless.sh", script]
    ]) createOrPropose(root, dest, fill(template(src), { script }), report);
  }
  return report;
}
function initTeam(root) {
  if (!isSetUp(root)) throw new FactoryError("no factory setup here; run init first");
  const report = newReport();
  const unfinished = read(root, IGNORE) === UNFINISHED_IGNORE;
  if (!unfinished && modeOf(root) === "team") {
    report.notes.push("already in team mode");
    return { ...report, review: [] };
  }
  const { tier } = loadConfig(root);
  readJson(path14.join(root, ".claude/settings.json"), {});
  const file = path14.join(root, IGNORE);
  const old = unfinished ? IGNORE_FILES.private : fs14.existsSync(file) ? read(root, IGNORE) : null;
  writeFile(file, UNFINISHED_IGNORE);
  try {
    const hidden2 = hidingRule(root);
    if (hidden2) throw new FactoryError(`.factory is still ignored by ${hidden2}; remove that rule and run init-mode team again`);
    sharedFiles(root, tier, report);
    createOrPropose(root, `${decisionsRel(root)}/.gitkeep`, "", report);
    ignoreRuntime(root, "runs", "worktrees", "cache");
  } catch (e) {
    if (old === null) fs14.rmSync(file);
    else writeFile(file, old);
    throw e;
  }
  writeFile(file, TEAM_IGNORE);
  report[old === null ? "created" : "updated"].push(IGNORE);
  const shared = [".factory", "AGENTS.md", "CLAUDE.md", ".claude/settings.json", ...isLegacy(root) ? ["docs/factory"] : []];
  const review = git(root, ["ls-files", "--modified", "--others", "--exclude-standard", "--", ...shared]);
  return { ...report, review: [...new Set(review.split("\n").filter(Boolean))] };
}
function createLabels(root, prefix = loadConfig(root).intake.labels_prefix) {
  return LABELS.map((l) => {
    const res = sh("gh", ["label", "create", `${prefix}${l}`, "--force", "--color", "5319e7", "--description", "software factory"], { cwd: root });
    return { label: `${prefix}${l}`, ok: res.status === 0, error: res.status === 0 ? void 0 : res.stderr?.trim() };
  });
}
function doctor(root) {
  const checks = [];
  const add = (name, ok, detail2, required = true) => checks.push({ name, ok, detail: detail2, required });
  add("config present", fs14.existsSync(configPath(root)), configPath(root));
  let cfg = null;
  try {
    cfg = loadConfig(root);
    add("config valid", true, `tier ${cfg.tier}`);
  } catch (e) {
    add("config valid", false, e.message);
  }
  const found = scan(root);
  add("git repository with a commit", found.is_git && found.has_commit, "the factory branches from HEAD");
  add("mode", true, modeOf(root));
  const charter = charterRel(root);
  if (has2(root, CHARTER) && has2(root, LEGACY_CHARTER)) add("charter", false, `two charters: ${CHARTER} and ${LEGACY_CHARTER}; keep one`);
  else {
    const ok = has2(root, charter) && !/TODO:/.test(read(root, charter));
    add("charter", ok, `${path14.join(root, charter)}${ok ? "" : ", with no TODO left"}`);
  }
  if (cfg) {
    for (const g of cfg.gates.required) add(`gate command: ${g}`, !!cfg.gates.commands?.[g], cfg.gates.commands?.[g] || "missing: gates will report MISCONFIGURED");
    if (cfg.execution.mode === "docker") {
      add("docker", found.docker_available, "required by execution.mode: docker");
      add("sandbox Dockerfile", has2(root, ".factory/sandbox/Dockerfile"), ".factory/sandbox/Dockerfile");
    }
  }
  const { table, problems } = priceTable(cfg);
  add("price table", !problems.length, problems.length ? problems.join("; ") : `prices as of ${table.as_of}`, false);
  add("gh authenticated", found.gh_authenticated, "needed for issues and pull requests", false);
  add("origin remote", !!found.remote, found.remote || "no remote: PRs cannot be opened", false);
  return { ok: checks.every((c) => c.ok || !c.required), checks };
}

// core/factoryctl/lib/dashboard.mjs
import fs19 from "node:fs";
import path19 from "node:path";
import http from "node:http";
import crypto6 from "node:crypto";
import { spawn as spawn2 } from "node:child_process";

// core/factoryctl/lib/central.mjs
import fs15 from "node:fs";
import path15 from "node:path";

// core/factoryctl/dashboard/economics-model.js
var ms = (t) => t instanceof Date ? t.getTime() : Date.parse(t);
var valid = (n) => Number.isFinite(n);
var labelOf = (asOf) => asOf ? `Estimate from API list prices as of ${asOf}` : "Estimate from API list prices";
function unionMs(agents, windows, now2) {
  const ok = ([s, e]) => valid(s) && valid(e) && e >= s;
  let spans = (agents || []).map((a) => [ms(a.started), ms(a.ended ?? a.last_seen)]).filter(ok);
  if (!spans.length) spans = (windows || []).map((w) => [ms(w.start), ms(w.end ?? now2)]).filter(ok);
  let total = 0;
  let edge = -Infinity;
  for (const [s, e] of spans.sort((a, b) => a[0] - b[0])) {
    if (e <= edge) continue;
    total += e - Math.max(s, edge);
    edge = e;
  }
  return total;
}
var waitsOf = (approvals, now2) => (approvals || []).map((a) => ({
  gate: a.name,
  requested: a.requested,
  decided: a.decided ?? null,
  ms: Math.max(0, ms(a.decided ?? now2) - ms(a.requested)) || 0
}));
var waitingMs = (approvals, now2) => waitsOf(approvals, now2).reduce((sum2, w) => sum2 + w.ms, 0);
function cacheHitRate(tokens) {
  if (!tokens) return null;
  const total = (tokens.input || 0) + (tokens.cache_read || 0) + (tokens.cache_write_5m || 0) + (tokens.cache_write_1h || 0);
  return total > 0 ? (tokens.cache_read || 0) / total : null;
}
function median(rows, key) {
  const list = rows || [];
  const values = list.filter((r) => r.coverage === "full" && typeof r[key] === "number").map((r) => r[key]).sort((a, b) => a - b);
  const mid = values.length >> 1;
  const value = !values.length ? null : values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  return { value, over: values.length, excluded: list.length - values.length };
}
function medianOf(rows) {
  const usd2 = median(rows, "usd");
  return { usd: usd2.value, messages: median(rows, "messages").value, over: usd2.over, excluded: usd2.excluded };
}

// core/factoryctl/lib/central.mjs
var NEEDS_YOU = ["awaiting_human", "pr_open", "blocked", "failed"];
var r64 = (x) => Math.round(x * 1e6) / 1e6;
var hide = (root, e) => String(e.message).split(root).join(".");
function projectSummary(project, now2) {
  const out = { id: project.id, name: project.name, available: false, running: 0, needs_you: 0, cost_today_usd: null, unreadable: 0, error: null };
  if (!folderExists(project.root)) return out;
  out.available = true;
  try {
    const dir = runsDir(project.root);
    for (const id of fs15.existsSync(dir) ? fs15.readdirSync(dir) : []) {
      if (id.startsWith(".")) continue;
      let run = null;
      try {
        run = readJson(path15.join(dir, id, "run.json"));
      } catch {
        out.unreadable++;
        continue;
      }
      if (run?.status === "running") out.running++;
      else if (NEEDS_YOU.includes(run?.status)) out.needs_you++;
    }
  } catch (e) {
    out.error = hide(project.root, e);
    return out;
  }
  try {
    const day = now2.toDateString();
    const rows = reportData(project.root).runs.filter((r) => new Date(r.created).toDateString() === day);
    out.cost_today_usd = r64(rows.reduce((sum2, r) => sum2 + (typeof r.usd === "number" ? r.usd : 0), 0));
  } catch (e) {
    out.error = hide(project.root, e);
  }
  return out;
}
function allEconomics(projects) {
  const rows = [];
  const infos = [];
  const totals = { runs: 0, messages: 0, usd: 0, tokens: {}, runs_without_cost: 0 };
  let asOf = null;
  for (const p of projects) {
    const info = { id: p.id, name: p.name, available: folderExists(p.root), error: null, as_of: null };
    infos.push(info);
    if (!info.available) continue;
    try {
      const d = reportData(p.root);
      info.as_of = d.as_of;
      if (!asOf || d.as_of > asOf) asOf = d.as_of;
      rows.push(...d.runs.map((r) => ({ ...r, project: p.id, project_name: p.name })));
      for (const k of ["runs", "messages", "usd", "runs_without_cost"]) totals[k] += d.totals[k];
      for (const [k, n] of Object.entries(d.totals.tokens)) totals.tokens[k] = (totals.tokens[k] || 0) + n;
    } catch (e) {
      info.error = hide(p.root, e);
    }
  }
  totals.usd = r64(totals.usd);
  rows.sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  return { label: labelOf(asOf), as_of: asOf, runs: rows, totals, cache_hit_rate: cacheHitRate(totals.tokens), median: medianOf(rows), projects: infos };
}

// core/factoryctl/lib/board.mjs
import fs17 from "node:fs";
import path17 from "node:path";

// core/factoryctl/dashboard/summary.js
var HEAD = /^#{2,3}[ \t]+summary[ \t]*$/i;
var ANY_HEAD = /^#{1,6}(?:[ \t]|$)/;
var OTHER_HEAD = /^#{2,3}(?:[ \t]|$)/;
var WINDOW = 8192;
var MAX_BULLETS = 5;
var MAX_TEXT = 140;
function parseSummary(text2) {
  if (typeof text2 !== "string" || !text2) return null;
  const lines3 = text2.split(/\r?\n/);
  let offset = 0;
  let at2 = -1;
  for (let i = 0; i < lines3.length; i++) {
    if (offset >= WINDOW) return null;
    if (HEAD.test(lines3[i])) {
      at2 = i;
      break;
    }
    if (OTHER_HEAD.test(lines3[i])) return null;
    offset += lines3[i].length + 1;
  }
  if (at2 < 0) return null;
  const bullets2 = [];
  let cur = null;
  for (const line of lines3.slice(at2 + 1)) {
    const bullet = /^[-*] (.+)/.exec(line);
    if (ANY_HEAD.test(line)) break;
    if (bullet) {
      if (cur !== null) bullets2.push(cur);
      cur = bullet[1].trim();
    } else if (/^ {2,}\S|^\t\S/.test(line) && cur !== null) {
      cur += ` ${line.trim()}`;
    } else if (line.trim() !== "") break;
  }
  if (cur !== null) bullets2.push(cur);
  const found = bullets2.filter(Boolean).slice(0, MAX_BULLETS);
  return found.length ? found : null;
}
function statusText(bullets2) {
  const first = Array.isArray(bullets2) ? bullets2[0] : bullets2;
  if (typeof first !== "string") return null;
  let s = first.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/`([^`]*)`/g, "$1").replace(/\*\*(?=\S)([^*]*?\S)\*\*/g, "$1").replace(/\*(?=\S)([^*]*?\S)\*/g, "$1").replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, "$1$2").replace(/\s+/g, " ").trim();
  if (!s) return null;
  if (s.length > MAX_TEXT) {
    s = s.slice(0, MAX_TEXT - 1);
    if (/[\uD800-\uDBFF]$/.test(s)) s = s.slice(0, -1);
    s += "\u2026";
  }
  return s;
}
function summaryFromTriage(triage) {
  const list = triage && Array.isArray(triage.summary) ? triage.summary : null;
  if (!list) return null;
  const found = list.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim()).slice(0, MAX_BULLETS);
  return found.length ? found : null;
}
function summaryFromFindings(findings) {
  if (typeof findings !== "string") return null;
  const found = [];
  for (const line of findings.replace(/^\s+/, "").split(/\r?\n/)) {
    const m = /^- (.+)/.exec(line);
    if (!m || !m[1].trim()) break;
    found.push(m[1].trim());
  }
  return found.length ? found.slice(0, MAX_BULLETS) : null;
}

// core/factoryctl/dashboard/board-model.js
var FAST = ["triage", "spec", "implement", "revise"];
var TEN_MIN = 6e5;
var STATE = { running: "active", awaiting_human: "waiting", blocked: "blocked", failed: "failed", pr_open: "pr", done: "done" };
var CHIP = { GREEN: "PASS", ACCEPT: "PASS", RED: "REJECT", MISCONFIGURED: "REJECT", REJECT: "REJECT" };
var modelFor = (stage, cfg) => stage.model || (stage.agent ? cfg?.models?.[stage.model_tier || (FAST.includes(stage.id) ? "fast" : "deep")] ?? null : null);
var roleOf = (name) => String(name || "").replace(/^.*:/, "").replace(/^factory-/, "");
var label = (id) => id === "pr" ? "PR review" : id.charAt(0).toUpperCase() + id.slice(1);
var titleOf = (task) => {
  const chars = Array.from(String(task ?? "").split("\n")[0].trim());
  return chars.length > 60 ? `${chars.slice(0, 59).join("")}\u2026` : chars.join("");
};
function buildColumns(cfg, runs = [], cards = []) {
  const cols = [];
  const agentOf = {};
  const make = (id, lab, kind, over = {}) => ({ id, label: lab, stages: [], role: "", model: null, kind, count: 0, dimmed: false, ...over });
  for (const s of cfg?.pipeline || []) {
    const home = s.trigger && s.agent && cols.find((c) => agentOf[c.id] === s.agent);
    if (home) {
      home.stages.push(s.id);
      continue;
    }
    agentOf[s.id] = s.agent;
    const n = s.debate?.proposers;
    const role = s.agent ? roleOf(s.agent) + (n ? ` + ${n} proposers` : "") : s.id === "pr" ? "you (GitHub)" : "you";
    cols.push(make(s.id, label(s.id), s.agent ? "agent" : "human", { stages: [s.id], role, model: modelFor(s, cfg) }));
  }
  if (cards.some((c) => c.column === "other")) cols.push(make("other", "Other", "other"));
  if (cfg) cols.push(make("done", "Done", "done"));
  for (const c of cols) {
    c.count = cards.filter((x) => x.column === c.id).length;
    const own = runs.map((r) => (r.stages || []).filter((s) => c.stages.includes(s.id))).filter((l) => l.length);
    c.dimmed = own.length > 0 && own.every((l) => l.every((s) => s.status === "skipped"));
  }
  return cols;
}
function placeRun(run, columns) {
  const home = (stage) => columns.find((c) => c.stages.includes(stage))?.id ?? "other";
  if (run.status === "done") return { stage: "done", column: columns.some((c) => c.id === "done") ? "done" : "other" };
  if (run.status === "pr_open") return { stage: "pr", column: home("pr") };
  const list = run.stages || [];
  const hit = list.find((s) => ["running", "gated", "failed"].includes(s.status)) || list.find((s) => s.status === "pending" && !s.trigger) || list.findLast((s) => s.status !== "skipped");
  return hit ? { stage: hit.id, column: home(hit.id) } : { stage: null, column: "other" };
}
var rejects = (events2, stages) => {
  const on = new Set((stages || []).filter((s) => s.loop?.on_reject).map((s) => s.id));
  return (events2 || []).filter((e) => e.type === "verdict" && on.has(e.stage) && e.data?.verdict === "REJECT").map((e) => ({ ts: e.ts, slice: e.data?.slice ?? 1 }));
};
var roundOf = (events2, stages, slice2 = 1) => 1 + rejects(events2, stages).filter((r) => r.slice === slice2).length;
var chipFor = (raw, { skipped = false } = {}) => skipped ? { result: "skipped", raw: null } : { result: raw && CHIP[raw] || "pending", raw: raw ?? null };
function roundsOf(events2, stages, gates2, slices = 1) {
  const rej = rejects(events2, stages);
  const crit = (stages || []).find((s) => s.id === "critique");
  const out = [];
  for (let slice2 = 1; slice2 <= slices; slice2++) {
    const ends = rej.filter((r) => r.slice === slice2).map((r) => r.ts);
    const votes = (events2 || []).filter((e) => e.type === "verdict" && (e.data?.slice ?? 1) === slice2);
    const runs = (gates2 || []).filter((g) => g.level !== "fast" && (g.slice ?? 1) === slice2).sort((a, b) => ms(a.ts) - ms(b.ts));
    [...ends, null].forEach((end, i) => {
      const [from, to] = [i ? ms(ends[i - 1]) : -Infinity, end ? ms(end) : Infinity];
      const last = (list) => list.filter((x) => ms(x.ts) > from && ms(x.ts) <= to).at(-1);
      const said = (id) => last(votes.filter((e) => e.stage === id))?.data.verdict;
      out.push({ slice: slice2, round: i + 1, gate: chipFor(last(runs)?.status), verifier: chipFor(said("verify")), critic: chipFor(said("critique"), { skipped: !crit || crit.status === "skipped" }), ts: end });
    });
  }
  return out;
}
function agentState(agent, status, now2, timeoutMin = 90) {
  if (agent.ended) return "done";
  if (status !== "running") return "ended";
  if (!agent.started) return "unknown";
  return ms(now2) - ms(agent.last_seen) < (agent.open_tool ? timeoutMin * 6e4 : TEN_MIN) ? "running" : "stale";
}
function buildAgents(events2, { status, now: now2, timeoutMin = 90, slice: slice2 = 1, stages = [] }) {
  const rows = /* @__PURE__ */ new Map();
  const calls = [];
  const rej = rejects(events2, stages);
  const verdicts = events2.filter((e) => e.type === "verdict");
  let stage = null;
  for (const e of events2) {
    if (e.type === "stage.start") stage = e.stage;
    if (!e.agent_id) {
      if (e.type === "hook.PreToolUse" && /^(Agent|Task)$/.test(e.data?.tool)) calls.push(e.data.description || null);
      continue;
    }
    if (!rows.has(e.agent_id)) rows.set(e.agent_id, { agent_id: e.agent_id, agent: null, stage, started: null, ended: null, last_seen: e.ts, open_tool: false, tool: null, called: null });
    const a = rows.get(e.agent_id);
    if (e.agent) a.agent = e.agent;
    a.last_seen = e.ts;
    if (e.type === "hook.SubagentStart") Object.assign(a, { started: e.ts, ended: null, open_tool: false, tool: null, called: calls.shift() ?? a.called });
    else if (e.type === "hook.SubagentStop") a.ended = e.ts;
    else if (/^hook\.(Pre|Post)ToolUse/.test(e.type)) {
      a.open_tool = e.type === "hook.PreToolUse";
      a.tool = `${e.data?.tool || ""} ${e.data?.command || e.data?.file || ""}`.trim();
    }
  }
  return [...rows.values()].filter((a) => a.agent).map((a) => {
    const state = agentState(a, status, now2, timeoutMin);
    const at2 = ms(a.started || a.last_seen);
    const next = verdicts.find((v) => ms(v.ts) >= at2);
    const sl = next ? next.data?.slice ?? 1 : slice2;
    return {
      agent_id: a.agent_id,
      agent: a.agent,
      role: roleOf(a.agent),
      stage: a.stage,
      slice: sl,
      round: 1 + rej.filter((r) => r.slice === sl && ms(r.ts) < at2).length,
      state,
      started: a.started,
      ended: a.ended,
      last_seen: a.last_seen,
      ms: a.started ? Math.max(0, ms(a.ended ?? a.last_seen) - at2) : 0,
      status: state === "running" ? a.tool || a.called : a.called,
      usd: null,
      model_seen: null
    };
  });
}
var minutesSince = (ts, now2) => Math.max(0, Math.floor((ms(now2) - ms(ts)) / 6e4));
function liveOf(agents, events2, { status, stage, now: now2 }) {
  const on = status === "running";
  if (!events2.some((e) => e.type === "hook.SubagentStart")) {
    const last = events2.at(-1);
    return { text: on ? `${stage || "run"} \xB7 last activity ${last ? minutesSince(last.ts, now2) : 0} min ago` : null, running: 0, total: 0, stale: 0, mode: "stage" };
  }
  const busy = (a) => a.state === "running" || a.state === "stale";
  const own = agents.filter((a) => a.stage === stage);
  let scope = own;
  if (agents.some(busy)) scope = agents.filter(own.some(busy) ? (a) => a.stage === stage || busy(a) : busy);
  const of = (state) => scope.filter((a) => a.state === state);
  const [running, stale] = [of("running"), of("stale")];
  const group = (role) => {
    const n = scope.filter((a) => a.role === role).length;
    return n > 1 ? `${n} ${role}s` : role;
  };
  let text2 = "no agent running";
  if (running.length) text2 = scope.length === 1 ? `${scope[0].role} running` : `${[...new Set(scope.map((a) => a.role))].map(group).join(" + ")}, ${running.length} running`;
  else if (stale.length) {
    const a = stale.reduce((x, y) => ms(y.last_seen) > ms(x.last_seen) ? y : x);
    text2 = `${a.role}: no signal for ${minutesSince(a.last_seen, now2)} min`;
  }
  return { text: on ? text2 : null, running: running.length, total: scope.length, stale: stale.length, mode: "agents" };
}
function cardParts(f, now2) {
  const { run, events: events2 = [], approvals = [], gates: gates2 = [], columns, cost = null, status_line = null, cost_refresh = null, timeoutMin = 90 } = f;
  const stages = run.stages || [];
  const slice2 = run.slice || 1;
  const { stage, column } = placeRun(run, columns);
  const agents = buildAgents(events2, { status: run.status, now: now2, timeoutMin, slice: slice2, stages });
  const rounds = roundsOf(events2, stages, gates2, slice2);
  const open = approvals.find((g) => g.status === "pending");
  const https = typeof run.pr === "string" && run.pr.startsWith("https://");
  let needs = null;
  if (run.status === "awaiting_human" && open) needs = { kind: "gate", gate: open.name, artifact: open.artifact ?? null };
  else if (run.status === "pr_open") needs = { kind: "pr", url: https ? run.pr : null, command: !https && run.branch ? `git diff ${run.base_branch || "main"}...${run.branch}` : null };
  else if (run.status === "blocked" || run.status === "failed") needs = { kind: "blocked", reason: run.reason ?? null };
  const card = {
    id: run.id,
    title: titleOf(run.task),
    issue: run.issue ?? null,
    column,
    stage,
    status: run.status,
    slice: slice2,
    slices: run.slices || 1,
    round: roundOf(events2, stages, slice2),
    revision: events2.filter((e) => e.type === "stage.triggered").length || null,
    state: STATE[run.status] || "waiting",
    live: liveOf(agents, events2, { status: run.status, stage, now: now2 }),
    chips: rounds.map(({ ts, ...chips }) => chips),
    started: run.created,
    ended: run.status === "done" ? run.ended ?? run.updated ?? null : null,
    needs,
    cost,
    cost_refresh,
    status_line,
    // Time the task was worked on or waiting on a person: agent time plus approval waits, so a pause (a usage limit,
    // a night) does not count. Wall time is `ended - started`.
    active_ms: unionMs(agents, [], now2) + waitingMs(approvals, now2)
  };
  return { card, rounds, agents };
}
var buildCard = (f, now2) => cardParts(f, now2).card;

// core/factoryctl/lib/transcript.mjs
import fs16 from "node:fs";
import os3 from "node:os";
import path16 from "node:path";
var HEAD2 = 64 * 1024;
var TAIL = 256 * 1024;
var CAP = 16e3;
var ITEMS = 200;
var LIST = 500;
var FIELD = 300;
var EDIT = ["Edit", "Write", "NotebookEdit"];
var cut = (s) => s.length > CAP ? { text: s.slice(0, CAP), truncated: true } : { text: s, truncated: false };
var parse = (line) => {
  try {
    const o = JSON.parse(line);
    return o && typeof o === "object" ? o : null;
  } catch {
    return null;
  }
};
var blocks = (m) => Array.isArray(m?.content) ? m.content : typeof m?.content === "string" ? [{ type: "text", text: m.content }] : [];
var textOf = (m) => blocks(m).filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n");
var targetOf = (i) => String(i?.file_path ?? i?.notebook_path ?? i?.pattern ?? i?.command ?? i?.url ?? i?.path ?? i?.description ?? "").slice(0, FIELD);
function slice(fd, pos, len) {
  const buf = Buffer.alloc(len);
  let got = 0;
  while (got < len) {
    const n = fs16.readSync(fd, buf, got, len - got, pos + got);
    if (!n) break;
    got += n;
  }
  return buf.subarray(0, got);
}
function salvage(line) {
  const m = /"content":\s*(?:\[\s*\{[^{}]*?"text":\s*)?"/.exec(line);
  if (!m) return null;
  const s = line.slice(m.index + m[0].length);
  let [i, end] = [0, s.length];
  while (i < s.length) {
    if (s[i] === '"') {
      end = i;
      break;
    }
    if (s[i] === "\\") {
      const n = s[i + 1] === "u" ? 6 : 2;
      if (i + n > s.length) {
        end = i;
        break;
      }
      i += n;
    } else i++;
  }
  try {
    return JSON.parse(`"${s.slice(0, end)}"`);
  } catch {
    return null;
  }
}
function askedFrom(buf, whole) {
  const lines3 = buf.toString("utf8").split("\n");
  const partial = whole ? null : lines3.pop();
  for (const l of lines3) {
    const o = parse(l);
    const text3 = o?.type === "user" ? textOf(o.message) : "";
    if (text3) return cut(text3);
  }
  const text2 = partial && partial.includes('"type":"user"') ? salvage(partial) : null;
  return text2 ? { text: text2.slice(0, CAP), truncated: true } : null;
}
function tailFrom(buf, skipFirst) {
  const lines3 = buf.toString("utf8").split("\n");
  if (skipFirst) lines3.shift();
  const [uses, seen, edited, read2] = [[], /* @__PURE__ */ new Set(), /* @__PURE__ */ new Set(), /* @__PURE__ */ new Set()];
  let report = null;
  for (const l of lines3) {
    const o = parse(l);
    if (o?.type !== "assistant") continue;
    const said = textOf(o.message);
    if (said) report = said;
    for (const b of blocks(o.message)) {
      if (b?.type !== "tool_use" || typeof b.name !== "string" || seen.has(b.id)) continue;
      seen.add(b.id);
      uses.push({ ts: o.timestamp ?? null, tool: b.name.slice(0, FIELD), target: targetOf(b.input) });
      const file = String(b.input?.file_path ?? b.input?.notebook_path ?? "").slice(0, FIELD);
      if (file && EDIT.includes(b.name)) edited.add(file);
      else if (file && b.name === "Read") read2.add(file);
    }
  }
  return { report: report === null ? null : cut(report), did: { total: uses.length, items: uses.slice(-ITEMS) }, files: { edited: [...edited].slice(0, LIST), read: [...read2].slice(0, LIST) } };
}
var none = (reason) => ({ asked: null, report: null, did: { total: 0, items: [] }, files: { edited: [], read: [] }, unavailable: [reason] });
function locate(root, runId, agentId, claudeDir) {
  const dir = costDir(root, runId);
  if (!fs16.existsSync(dir)) return { reason: "no cost data" };
  let st;
  try {
    st = JSON.parse(fs16.readFileSync(path16.join(dir, "state.json"), "utf8"));
  } catch (e) {
    return { reason: e.code === "ENOENT" ? "no cost data" : "cost state not readable" };
  }
  if (st?.version !== 1 || !st.files || typeof st.files !== "object" || Array.isArray(st.files)) return { reason: "cost state not readable" };
  const hit = Object.entries(st.files).find(([, e]) => e?.kind === "agent" && e.agent_id === agentId);
  if (!hit || !path16.isAbsolute(hit[0])) return { reason: "transcript not found" };
  let real3;
  try {
    real3 = fs16.realpathSync(hit[0]);
  } catch {
    return { reason: "transcript not found" };
  }
  let projects;
  try {
    projects = fs16.realpathSync(path16.join(claudeDir, "projects"));
  } catch {
    return { reason: "transcript outside projects directory" };
  }
  if (!real3.startsWith(projects + path16.sep)) return { reason: "transcript outside projects directory" };
  return { file: real3 };
}
function readAgentTranscript(root, runId, agentId, claudeDir = process.env.CLAUDE_CONFIG_DIR || path16.join(os3.homedir(), ".claude")) {
  const found = locate(root, runId, agentId, claudeDir);
  if (!found.file) return none(found.reason);
  let fd;
  try {
    fd = fs16.openSync(found.file, "r");
    const size2 = fs16.fstatSync(fd).size;
    if (!fs16.fstatSync(fd).isFile()) return none("transcript not found");
    const head = slice(fd, 0, Math.min(size2, HEAD2));
    const start = Math.max(0, size2 - TAIL);
    const tail2 = tailFrom(slice(fd, start, size2 - start), start > 0);
    return { asked: askedFrom(head, size2 <= HEAD2), report: tail2.report, did: tail2.did, files: tail2.files, unavailable: [] };
  } catch {
    return none("transcript not found");
  } finally {
    if (fd !== void 0) fs16.closeSync(fd);
  }
}

// core/factoryctl/lib/board.mjs
var IDLE = { state: "idle", last_tick: null, current: null };
var DONE_MAX = 20;
var SETTLED2 = ["done", "blocked", "failed"];
var LATEST = ["triage.json", "arch/decision.md", "arch/ARCHITECTURE.html", "arch/ARCHITECTURE.md", "spec/SPEC.md", "verify.json", "critique.json", "pr-body.md"];
var r65 = (x) => Math.round(x * 1e6) / 1e6;
var when = (c) => Date.parse(c.ended ?? c.started) || 0;
function ledgerTotal(root) {
  try {
    const { lines: lines3 } = readLedger(root);
    const usd2 = lines3.reduce((sum2, l) => sum2 + (typeof l.usd === "number" ? l.usd : 0), 0);
    return { runs: lines3.length, usd: r65(usd2) };
  } catch (e) {
    return { runs: null, usd: null, error: e.message };
  }
}
var parse2 = (text2) => {
  try {
    return JSON.parse(text2);
  } catch {
    return void 0;
  }
};
var lines2 = (file) => {
  try {
    return fs17.readFileSync(file, "utf8").split("\n").filter(Boolean).map(parse2).filter((e) => e && typeof e === "object");
  } catch {
    return [];
  }
};
function readFacts(root, id) {
  const dir = runDir(root, id);
  const run = readJson(path17.join(dir, "run.json"));
  if (!run) return null;
  const [approvals, gates2] = [[], []];
  let names = [];
  try {
    names = fs17.readdirSync(path17.join(dir, "gates")).sort();
  } catch {
  }
  for (const f of names) {
    let g;
    try {
      g = parse2(fs17.readFileSync(path17.join(dir, "gates", f), "utf8"));
    } catch {
      continue;
    }
    if (g && f.startsWith("approval-")) approvals.push(g);
    else if (g && /^(fast|full|deep)-/.test(f)) gates2.push(g);
  }
  return { run, events: lines2(path17.join(dir, "events.jsonl")), approvals, gates: gates2 };
}
var openingComment = (html) => /^\s*(?:<!doctype[^>]*>\s*)?<!--([\s\S]*?)-->/i.exec(html.slice(0, 16384))?.[1].trim() ?? "";
function leftOver2(dir, format) {
  if (format !== "html") return false;
  try {
    const gate = JSON.parse(fs17.readFileSync(path17.join(dir, "gates", "approval-architect.json"), "utf8"));
    return gate.artifact !== "arch/ARCHITECTURE.md" || gate.status === "rejected";
  } catch {
    return true;
  }
}
function statusLine(dir, format) {
  const old = leftOver2(dir, format) ? "arch/ARCHITECTURE.md" : null;
  const from = LATEST.findLast((rel) => rel !== old && fs17.existsSync(path17.join(dir, rel)));
  if (!from) return null;
  try {
    const text2 = fs17.readFileSync(path17.join(dir, from), "utf8");
    const json = from.endsWith(".json") ? JSON.parse(text2) : null;
    const bullets2 = json ? from === "triage.json" ? summaryFromTriage(json) : summaryFromFindings(json.findings) : parseSummary(from.endsWith(".html") ? openingComment(text2) : text2);
    const line = statusText(bullets2);
    return line ? { text: line, from } : null;
  } catch {
    return null;
  }
}
function cardCost(root, id) {
  try {
    const s = readSummary(root, id);
    return s ? { usd: s.usd, coverage: s.coverage, as_of: s.as_of, generated: s.generated, estimate: true } : null;
  } catch (e) {
    return { error: e.message };
  }
}
var loadCfg = (root) => {
  try {
    return { cfg: loadConfig(root), error: null };
  } catch (e) {
    return { cfg: null, error: e.message };
  }
};
var cache = /* @__PURE__ */ new Map();
function stamp(root, id, columns) {
  const dir = runDir(root, id);
  const stat = (f) => {
    try {
      const s = fs17.statSync(path17.join(dir, f));
      return `${s.mtimeMs}:${s.size}`;
    } catch {
      return "-";
    }
  };
  return [stat("run.json"), stat("events.jsonl"), stat("cost/summary.json"), columns.map((c) => `${c.id}:${c.stages}`).join(",")].join("|");
}
function cardOf(root, id, cfg, columns, now2) {
  const key = `${root}\0${id}`;
  const format = cfg?.documents.format;
  const sig = `${stamp(root, id, columns)}|${format}`;
  const hit = cache.get(key);
  if (hit?.sig === sig) return hit;
  const f = readFacts(root, id);
  if (!f) return null;
  const card = buildCard({ ...f, columns, cost: cardCost(root, id), status_line: statusLine(runDir(root, id), format), timeoutMin: cfg?.limits.run_timeout_min }, now2);
  if (!SETTLED2.includes(f.run.status)) return { run: f.run, card };
  if (cache.size > 1e3) cache.clear();
  cache.set(key, { sig, run: f.run, card });
  return cache.get(key);
}
function buildBoard(root, { now: now2 = /* @__PURE__ */ new Date(), poller = IDLE, refreshOf = () => null } = {}) {
  const { cfg, error } = loadCfg(root);
  const columns = buildColumns(cfg);
  const [runs, cards, unreadable] = [[], [], []];
  let ids = [];
  try {
    ids = fs17.readdirSync(runsDir(root), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
  }
  for (const id of ids) {
    try {
      const got = cardOf(root, id, cfg, columns, now2);
      if (!got) continue;
      runs.push(got.run);
      cards.push({ ...got.card, cost_refresh: refreshOf(id) });
    } catch (e) {
      unreadable.push({ id, error: e.message });
    }
  }
  cards.sort((a, b) => Date.parse(b.started) - Date.parse(a.started));
  const hidden2 = new Set(cards.filter((c) => c.status === "done").sort((a, b) => when(b) - when(a)).slice(DONE_MAX).map((c) => c.id));
  const shown = cards.filter((c) => !hidden2.has(c.id));
  return {
    repo: path17.basename(root),
    error,
    server_now: now2.toISOString(),
    review_queue_max: cfg?.limits.review_queue_max ?? null,
    columns: buildColumns(cfg, runs, shown),
    cards: shown,
    unreadable,
    hidden_done: hidden2.size,
    ledger: ledgerTotal(root),
    poller
  };
}
function boardOf(root, id, now2 = /* @__PURE__ */ new Date(), refreshOf = () => null) {
  const { cfg } = loadCfg(root);
  const f = readFacts(root, id);
  if (!f) throw new Error(`run not found: ${id}`);
  const { card, rounds, agents } = cardParts({ ...f, columns: buildColumns(cfg), cost: cardCost(root, id), status_line: statusLine(runDir(root, id), cfg?.documents.format), timeoutMin: cfg?.limits.run_timeout_min }, now2);
  let records = [];
  try {
    records = readRecords(root, id);
  } catch {
  }
  const rows = agents.map((a) => {
    const mine = records.filter((r) => r.agent_id === a.agent_id);
    const priced = mine.filter((r) => typeof r.usd === "number");
    return { ...a, usd: priced.length ? r65(priced.reduce((sum2, r) => sum2 + r.usd, 0)) : null, model_seen: mine.at(-1)?.model ?? null };
  });
  let summary = null;
  try {
    summary = readSummary(root, id);
  } catch {
  }
  const windows = [];
  for (const e of f.events) {
    if (e.type === "stage.start") {
      for (const w of windows) w.end ??= e.ts;
      windows.push({ stage: e.stage, start: e.ts, end: null });
    } else if (e.type === "stage.end") {
      const w = windows.findLast((x) => x.stage === e.stage && !x.end);
      if (w) w.end = e.ts;
    }
  }
  const usdOf = (groups) => Object.fromEntries(Object.entries(groups || {}).map(([k, v]) => [k, v.usd]));
  const economics = {
    by_stage: usdOf(summary?.by_stage),
    by_model: Object.fromEntries(Object.entries(summary?.by_model || {}).map(([k, v]) => [k, { usd: v.usd, tokens: v.tokens }])),
    working_ms: unionMs(rows, windows, now2),
    waiting_ms: waitingMs(f.approvals, now2),
    waits: waitsOf(f.approvals, now2),
    cache_hit_rate: cacheHitRate(summary?.tokens),
    coverage: summary?.coverage ?? null,
    as_of: summary?.as_of ?? null,
    label: summary ? labelOf(summary.as_of) : null
  };
  return { card: { ...card, cost_refresh: refreshOf(id) }, rounds, agents: rows, economics };
}
function buildEconomics(root) {
  const d = reportData(root);
  return { label: labelOf(d.as_of), as_of: d.as_of, runs: d.runs, totals: d.totals, cache_hit_rate: cacheHitRate(d.totals.tokens), median: medianOf(d.runs) };
}
var AGENT_ID = /^[A-Za-z0-9][\w.-]*$/;
var isAgentId = (id) => typeof id === "string" && AGENT_ID.test(id);
var TOKENS = ["input", "output", "cache_read", "cache_write_5m", "cache_write_1h"];
var sumUsd = (rows) => {
  const p = rows.filter((r) => typeof r.usd === "number");
  return p.length ? r65(p.reduce((s, r) => s + r.usd, 0)) : null;
};
function described(events2) {
  const [calls, out] = [[], /* @__PURE__ */ new Map()];
  for (const e of events2) {
    if (!e.agent_id) {
      if (e.type === "hook.PreToolUse" && /^(Agent|Task)$/.test(e.data?.tool)) calls.push(e.data.description || null);
    } else if (e.type === "hook.SubagentStart") out.set(e.agent_id, calls.shift() ?? null);
  }
  return out;
}
function agentDetail(root, id, agentId, now2 = /* @__PURE__ */ new Date()) {
  const f = AGENT_ID.test(id) ? readFacts(root, id) : null;
  if (!f) throw new Error(`run not found: ${id}`);
  if (!f.events.some((e) => e.agent_id === agentId)) return null;
  const { cfg } = loadCfg(root);
  const row = cardParts({ ...f, columns: buildColumns(cfg), timeoutMin: cfg?.limits.run_timeout_min }, now2).agents.find((a) => a.agent_id === agentId) ?? { agent: null, stage: null, state: "unknown", started: null, ended: null, ms: 0 };
  let records = [];
  try {
    records = readRecords(root, id).filter((r) => r.agent_id === agentId);
  } catch {
  }
  const stage = cfg?.pipeline.find((s) => s.id === row.stage);
  const by_model = {};
  for (const m of new Set(records.map((r) => r.model))) {
    const mine = records.filter((r) => r.model === m);
    by_model[m] = { messages: mine.length, usd: sumUsd(mine) };
  }
  const tr = readAgentTranscript(root, id, agentId);
  const call = described(f.events).get(agentId);
  const none2 = { text: null, source: null };
  return {
    agent_id: agentId,
    agent: row.agent,
    stage: row.stage,
    model_configured: stage ? modelFor(stage, cfg) : null,
    model_seen: records.at(-1)?.model ?? null,
    state: row.state,
    started: row.started,
    ended: row.ended,
    ms: row.ms,
    asked: tr.asked ? { ...tr.asked, source: "transcript" } : call ? { text: call.slice(0, CAP), truncated: call.length > CAP, source: "description" } : none2,
    did: tr.did,
    files: tr.files,
    report: tr.report ? { ...tr.report, source: "transcript" } : none2,
    tokens: records.length ? Object.fromEntries(TOKENS.map((k) => [k, records.reduce((s, r) => s + (r.tokens?.[k] || 0), 0)])) : null,
    usd: sumUsd(records),
    by_model,
    estimate: true,
    unavailable: tr.unavailable
  };
}

// core/factoryctl/lib/cost-poller.mjs
import { spawn } from "node:child_process";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var RUN_ID = /^[A-Za-z0-9][\w.-]*$/;
var BUSY = /cost refresh for run \S+ is busy/;
var BIN = fileURLToPath2(new URL("../bin/factoryctl.mjs", import.meta.url));
var defaultRefresh = (runId, root) => spawn(process.execPath, [BIN, "cost", "--run", runId, "--json"], { cwd: root, stdio: ["ignore", "ignore", "pipe"] });
function createPoller({ pending, refresh = defaultRefresh, tickMs = 5e3, killMs = 3e4, skipMs = 3e5, now: now2 = () => /* @__PURE__ */ new Date() }) {
  const runs = /* @__PURE__ */ new Map();
  const states = /* @__PURE__ */ new Map();
  let live = null;
  let lastKey = null;
  let lastTick = null;
  const keyOf = (c) => `${c.project}\0${c.run}`;
  function record(c, state, error, skip = false) {
    runs.set(keyOf(c), { cost_refresh: { state, at: now2().toISOString(), error }, skipUntil: skip ? Date.now() + skipMs : 0 });
    states.set(c.project, state === "ok" ? "ok" : "error");
  }
  function start(c) {
    let proc;
    try {
      proc = refresh(c.run, c.root);
    } catch (e) {
      return record(c, "failed", String(e.message).slice(0, 200));
    }
    let stderr = "";
    let killed = false;
    proc.stdout?.resume();
    proc.stderr?.on("data", (d) => {
      if (stderr.length < 4096) stderr += d;
    });
    const timer2 = setTimeout(() => {
      killed = true;
      record(c, "timeout", `killed after ${killMs} ms`, true);
      proc.kill("SIGKILL");
    }, killMs);
    const finish = (code, error) => {
      if (live?.proc !== proc) return;
      clearTimeout(timer2);
      live = null;
      if (killed) return;
      const first = (error ? error.message : stderr.split("\n").find((l) => l.trim()) || `exited with code ${code}`).slice(0, 200);
      if (code === 0 && !error) record(c, "ok", null, !!c.once);
      else record(c, BUSY.test(first) ? "busy" : "failed", first);
    };
    proc.once("error", (e) => finish(null, e));
    proc.once("close", (code) => finish(code));
    live = { proc, timer: timer2, project: c.project, run: c.run };
  }
  function tick() {
    if (live) return;
    let all = [];
    try {
      all = pending().filter((c) => RUN_ID.test(c.run));
    } catch {
    }
    if (!all.length) return;
    lastTick = now2().toISOString();
    const from = all.findIndex((c) => keyOf(c) === lastKey) + 1;
    for (let i = 0; i < all.length; i++) {
      const c = all[(from + i) % all.length];
      if ((runs.get(keyOf(c))?.skipUntil ?? 0) > Date.now()) continue;
      lastKey = keyOf(c);
      return start(c);
    }
  }
  const timer = setInterval(tick, tickMs);
  timer.unref();
  return {
    tick,
    refreshOf: (project, run) => runs.get(`${project}\0${run}`)?.cost_refresh ?? null,
    view: (project) => ({ state: states.get(project) ?? "idle", last_tick: lastTick, current: live?.project === project ? live.run : null }),
    /** Kills a live child and clears the timers. */
    stop() {
      clearInterval(timer);
      if (!live) return;
      clearTimeout(live.timer);
      live.proc.kill("SIGKILL");
      live = null;
    }
  };
}

// core/factoryctl/lib/pages.mjs
import fs18 from "node:fs";
import path18 from "node:path";
import crypto5 from "node:crypto";
var TYPES = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml; charset=utf-8",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  mp4: "video/mp4",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg"
};
var HEADERS = {
  "content-security-policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads allow-modals; frame-ancestors 'self'",
  "access-control-allow-origin": "*",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "cache-control": "no-store"
};
var LIMIT = 200;
var WALK_LIMIT = 5e3;
var pageKey = (token, project, run) => crypto5.createHmac("sha256", token).update(`page\0${project}\0${run}`).digest("base64url");
var realOf = (p) => {
  try {
    return fs18.realpathSync.native(p);
  } catch {
    return null;
  }
};
var within = (dir, p) => p.startsWith(dir + path18.sep);
var hidden = (parts) => parts.some((p) => p.startsWith("."));
var extOf = (name) => path18.extname(name).slice(1).toLowerCase();
var partsOf = (folder) => folder.split("/").filter((p) => p && p !== ".");
var statOf = (p) => {
  try {
    return fs18.statSync(p);
  } catch {
    return null;
  }
};
function settings(root) {
  try {
    const { format, locations, assets } = loadConfig(root).documents;
    return { format, locations: locations.map(partsOf), assets: assets.map(partsOf) };
  } catch {
    return { format: "markdown", locations: [], assets: [] };
  }
}
function baseOf(root, run) {
  const parts = [".factory", "worktrees", run.id];
  const own = realOf(path18.join(root, ...parts));
  return own && run.worktree && realOf(run.worktree) === own ? parts : [];
}
function folders(root, base, configured) {
  const top = realOf(path18.join(root, ...base));
  if (!top) return [];
  return configured.flatMap((folder) => {
    const real3 = realOf(path18.join(top, ...folder));
    if (!real3 || !within(top, real3) || path18.relative(top, real3).split(path18.sep).some((p) => [".git", ".factory"].includes(p.toLowerCase()))) return [];
    return [{ parts: [...base, ...folder], real: real3, repo: true }];
  });
}
function runFolders(root, id) {
  const own = realOf(runDir(root, id));
  if (!own) return [];
  return ["arch", "spec"].flatMap((sub) => {
    const real3 = realOf(path18.join(own, sub));
    return real3 === path18.join(own, sub) ? [{ parts: [".factory", "runs", id, sub], real: real3 }] : [];
  });
}
function allowed(root, run) {
  const { locations, assets } = settings(root);
  const listed2 = [...locations, ...assets];
  const base = baseOf(root, run);
  return [...runFolders(root, run.id), ...folders(root, [], listed2), ...base.length ? folders(root, base, listed2) : []];
}
function resolveIn(root, dirs, parts, types = TYPES) {
  if (parts.some((p) => !p || p === "." || p === ".." || /[/\\\0]/.test(p))) return null;
  const named = dirs.some((d) => parts.length > d.parts.length && d.parts.every((p, i) => p === parts[i]) && !hidden(parts.slice(d.parts.length)));
  if (!named || !Object.hasOwn(types, extOf(parts.at(-1)))) return null;
  const real3 = realOf(path18.join(root, ...parts));
  if (!real3 || !Object.hasOwn(types, extOf(real3)) || !statOf(real3)?.isFile()) return null;
  const inside = dirs.filter((d) => within(d.real, real3) && !hidden(path18.relative(d.real, real3).split(path18.sep)));
  const kept = [".factory", ".git"].map((name) => realOf(path18.join(root, name))).filter(Boolean);
  return inside.some((d) => !d.repo || d.parts[0] === ".factory" || !kept.some((k) => within(k, real3))) ? real3 : null;
}
function walk(dir, under = [], budget = { left: WALK_LIMIT, seen: /* @__PURE__ */ new Set() }) {
  let entries = [];
  try {
    const here = path18.join(dir, ...under);
    const { dev, ino } = fs18.statSync(here);
    if (budget.seen.has(`${dev}:${ino}`)) return [];
    budget.seen.add(`${dev}:${ino}`);
    entries = fs18.readdirSync(here, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.filter((e) => !e.name.startsWith(".")).flatMap((e) => {
    if (--budget.left < 0) return [];
    return e.isDirectory() ? walk(dir, [...under, e.name], budget) : [[...under, e.name]];
  });
}
var urlOf = (prefix, real3, parts) => {
  const s = prefix && statOf(real3);
  return s ? `${prefix}${parts.map(encodeURIComponent).join("/")}?v=${s.mtimeMs}-${s.size}` : null;
};
var listed = (entries) => Object.fromEntries(entries.filter(([, url]) => url));
function repository(root, run, prefix) {
  const base = baseOf(root, run);
  const dirs = folders(root, base, settings(root).locations);
  const docs = /* @__PURE__ */ new Map();
  const budget = { left: WALK_LIMIT, seen: /* @__PURE__ */ new Set() };
  for (const d of dirs) {
    for (const rest of walk(path18.join(root, ...d.parts), [], budget)) {
      const parts = [...d.parts, ...rest];
      const kind = /\.(md|html)$/.exec(parts.at(-1))?.[1];
      const real3 = kind && resolveIn(root, dirs, parts, { md: true, html: true });
      if (!real3) continue;
      const name = parts.slice(base.length).join("/");
      const stem = name.slice(0, -kind.length - 1);
      (docs.get(stem) ?? docs.set(stem, {}).get(stem))[kind] = { name, real: real3, parts };
    }
  }
  const first = (d) => (d.html ?? d.md).name;
  const byName = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const shown = [...docs.values()].sort((a, b) => byName(first(a), first(b))).slice(0, LIMIT);
  const pages = shown.flatMap((d) => d.html ? [d.html] : []).sort((a, b) => byName(a.name, b.name));
  return {
    files: shown.flatMap((d) => d.md ? [d.md.name] : []).sort(),
    pages: listed(pages.map((p) => [p.name, urlOf(prefix, p.real, p.parts)])),
    truncated: docs.size > LIMIT || budget.left < 0
  };
}
function repositoryDoc(root, run, name) {
  const base = baseOf(root, run);
  if (!/\.md$/.test(name)) return null;
  const file = resolveIn(root, folders(root, base, settings(root).locations), [...base, ...name.split("/")], { md: true });
  return file && fs18.readFileSync(file, "utf8");
}
function gateVersion(root, id, name) {
  const artifact = readGate(root, id, name)?.artifact;
  if (!artifact) return null;
  const dir = path18.resolve(runDir(root, id));
  const hash = crypto5.createHash("sha256");
  let found = false;
  for (const rel of /* @__PURE__ */ new Set([artifact, artifact.replace(/\.md$/, ".html")])) {
    const file = path18.resolve(dir, rel);
    let content = null;
    if (within(dir, file) && statOf(file)?.isFile()) {
      try {
        content = fs18.readFileSync(file);
      } catch {
        content = Buffer.from("unreadable");
      }
    }
    found ||= content !== null;
    hash.update(`${rel}\0${content === null ? -1 : content.length}\0`);
    if (content) hash.update(content);
  }
  return found ? hash.digest("base64url") : null;
}
function documentsView(root, id, page) {
  const run = loadRun(root, id);
  const prefix = page && `/page/${page.project}/${encodeURIComponent(run.id)}/${pageKey(page.token, page.project, run.id)}/`;
  const versions = {};
  for (const file of walk(path18.join(runDir(root, run.id), "gates"))) {
    const gate = /^approval-([\w-]+)\.json$/.exec(file.join("/"))?.[1];
    if (!gate || readGate(root, run.id, gate)?.status !== "pending") continue;
    const version = gateVersion(root, run.id, gate);
    if (version) versions[gate] = version;
  }
  const own = runFolders(root, run.id);
  const pages = [];
  const outdated = [];
  for (const sub of ["arch", "spec"]) {
    for (const rest of walk(path18.join(runDir(root, run.id), sub))) {
      const parts = [".factory", "runs", run.id, sub, ...rest];
      const real3 = /\.html$/.test(rest.at(-1)) && resolveIn(root, own, parts);
      if (!real3) continue;
      const name = [sub, ...rest].join("/");
      pages.push([name, urlOf(prefix, real3, parts)]);
      const md = name.replace(/\.html$/, ".md");
      if (statOf(path18.join(runDir(root, run.id), md))?.mtimeMs > statOf(real3)?.mtimeMs) outdated.push(md);
    }
  }
  return { documents: { format: settings(root).format }, pages: listed(pages), outdated, versions, repository: repository(root, run, prefix) };
}
function answer(res, code, type, body) {
  res.writeHead(code, { "content-type": type, ...HEADERS });
  res.end(body);
}
var refusePage = (res, code, error) => answer(res, code, "application/json; charset=utf-8", JSON.stringify({ error }));
var same = (a, b) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && crypto5.timingSafeEqual(x, y);
};
function loggable(segments, key) {
  let out = segments.map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s.replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
  }).join("/").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "");
  while (out.includes(key)) out = out.replaceAll(key, "");
  return out;
}
function servePage(req, res, { token, resolve, readFile: readFile2 = fs18.readFileSync }) {
  const [, , ...segments] = req.url.split(/[?#]/)[0].split("/");
  const decoded = segments.map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return null;
    }
  });
  const [project, id, key, ...parts] = decoded;
  const missing = () => refusePage(res, 404, "not found");
  if (!project || !id || !key || !/^[\w.-]+$/.test(id) || id.startsWith(".") || !same(key, pageKey(token, project, id))) return missing();
  let file = null;
  try {
    const root = resolve(project);
    if (req.method === "GET" && root && parts.every((p) => p !== null)) file = resolveIn(root, allowed(root, loadRun(root, id)), parts);
  } catch {
  }
  if (!file) {
    console.error(`page refused: ${loggable(segments.slice(3), key)}`);
    return missing();
  }
  let body;
  try {
    body = readFile2(file);
  } catch {
    return refusePage(res, 500, "cannot read the file");
  }
  return answer(res, 200, TYPES[extOf(parts.at(-1))], body);
}

// core/factoryctl/lib/dashboard.mjs
var TYPES2 = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
var TEXT = /\.(md|json|jsonl|log|txt)$/;
var LIVE = ["running", "awaiting_human", "pr_open"];
function idsWhere(root, want) {
  let names = [];
  try {
    names = fs19.readdirSync(runsDir(root)).sort();
  } catch {
    return [];
  }
  return names.filter((id) => {
    try {
      return want.includes(readJson(path19.join(runDir(root, id), "run.json"))?.status);
    } catch {
      return false;
    }
  });
}
function sweep(root, st) {
  let names;
  try {
    names = fs19.readdirSync(runsDir(root));
  } catch {
    return null;
  }
  const costs = /* @__PURE__ */ new Map();
  const stat = (id, ...f) => {
    try {
      return fs19.statSync(path19.join(runDir(root, id), ...f));
    } catch {
      return null;
    }
  };
  const stamp2 = names.flatMap((id) => ["run.json", "events.jsonl"].map((f) => {
    const s = stat(id, f);
    return s ? `${id}/${f}:${s.mtimeMs}:${s.size}` : "";
  })).join("|");
  for (const id of names) {
    const s = stat(id, "cost", "summary.json");
    if (s) costs.set(id, s.mtimeMs);
  }
  const runs = st.costs ? [...costs].filter(([id, m]) => st.costs.get(id) !== m).map(([id]) => id).sort() : [];
  const changed = stamp2 !== st.stamp;
  Object.assign(st, { stamp: stamp2, costs });
  return { changed, runs };
}
function artifacts(dir, base = dir) {
  if (!fs19.existsSync(dir)) return [];
  return fs19.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full2 = path19.join(dir, e.name);
    if (e.isDirectory()) return artifacts(full2, base);
    return TEXT.test(e.name) ? [path19.relative(base, full2)] : [];
  }).sort();
}
function confined(dir, rel) {
  if (!rel || !TEXT.test(rel)) return null;
  const full2 = path19.resolve(dir, rel);
  if (!full2.startsWith(path19.resolve(dir) + path19.sep) || !fs19.existsSync(full2)) return null;
  const real3 = fs19.realpathSync(full2);
  return real3.startsWith(fs19.realpathSync(dir) + path19.sep) ? real3 : null;
}
function tail(file, lines3) {
  const text2 = fs19.readFileSync(file, "utf8");
  return lines3 ? text2.split("\n").slice(-lines3).join("\n") : text2;
}
function events(root, id, limit = 300) {
  const file = path19.join(runDir(root, id), "events.jsonl");
  if (!fs19.existsSync(file)) return [];
  return tail(file, limit && limit + 1).split("\n").filter(Boolean).flatMap((l) => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  });
}
function agentRows(events2) {
  const rows = /* @__PURE__ */ new Map();
  for (const e of events2) {
    const key = e.agent_id || (e.type.startsWith("hook.Subagent") ? e.agent : null);
    if (!key) continue;
    const row = rows.get(key) || { agent: null, start: e.ts, end: null, last: "", model: "" };
    if (e.agent) row.agent = e.agent;
    if (e.type === "hook.SubagentStop") row.end = e.ts;
    if (e.data?.tool) row.last = `${e.data.tool} ${e.data.command || e.data.file || ""}`;
    if (e.model) row.model = e.model;
    rows.set(key, row);
  }
  return [...rows.values()].filter((row) => row.agent);
}
var gates = (root, run) => run.stages.map((s) => readGate(root, run.id, s.id)).filter(Boolean);
function costOf(root, id, shape) {
  try {
    const s = readSummary(root, id);
    return s ? shape(s) : null;
  } catch (e) {
    return { error: e.message };
  }
}
var brief = (s) => ({ usd: s.usd, messages: s.messages, coverage: s.coverage, as_of: s.as_of, unpriced: s.unpriced, generated: s.generated });
var full = (s) => ({
  summary: { ...brief(s), problems: s.problems, tokens: s.tokens, transcripts: s.transcripts, skipped_lines: s.skipped_lines },
  by_stage: s.by_stage,
  by_agent: s.by_agent,
  by_model: s.by_model,
  coverage: s.coverage
});
function overview(root) {
  let cfg = null;
  let error = null;
  try {
    cfg = loadConfig(root);
  } catch (e) {
    error = e.message;
  }
  return {
    repo: path19.basename(root),
    error,
    review_queue_max: cfg?.limits.review_queue_max ?? null,
    runs: listRuns(root).map((r) => ({ ...r, gates: gates(root, r), cost: costOf(root, r.id, brief) })),
    ledger: ledgerTotal(root)
  };
}
function detail(root, id, page) {
  const run = loadRun(root, id);
  const dir = runDir(root, id);
  const verdicts = fs19.readdirSync(path19.join(dir, "gates")).filter((f) => /^(fast|full|deep)-/.test(f)).map((f) => JSON.parse(fs19.readFileSync(path19.join(dir, "gates", f), "utf8"))).sort((a, b) => a.ts.localeCompare(b.ts));
  const all = events(root, id, 0);
  const history = all.filter((e) => e.type === "verdict");
  return { ...run, gates: gates(root, run), verdicts, history, agents: agentRows(all), events: all.slice(-300), artifacts: artifacts(dir).filter((f) => !/^(templates|cost)\//.test(f)), cost: costOf(root, id, full), ...documentsView(root, id, page) };
}
function resume(root, run, central) {
  let cfg;
  try {
    cfg = loadConfig(root);
  } catch (e) {
    if (central) return false;
    throw e;
  }
  const template2 = cfg.dashboard.resume_command;
  const allow = cfg.dashboard.allow_resume;
  if (!(typeof allow === "boolean" ? allow : !central) || !run.unattended || !template2?.length) return false;
  const [cmd, ...args] = template2.map((a) => a.replaceAll("{id}", run.id));
  const out = fs19.openSync(path19.join(runDir(root, run.id), "logs", "resume.log"), "a");
  const child = spawn2(cmd, args, { cwd: root, detached: true, stdio: ["ignore", out, out] });
  child.on("error", (e) => addEvent(root, run.id, "resume.failed", { error: e.message }));
  child.unref();
  addEvent(root, run.id, "resume.spawned", { command: cmd });
  return true;
}
function createServer(root, token = crypto6.randomBytes(18).toString("base64url"), opts = {}) {
  const { central = false, stampMs = 700, pingMs = 25e3, tickMs = 5e3, now: now2 = () => /* @__PURE__ */ new Date() } = opts;
  const only = central ? null : projectId(root);
  const registry = central ? registryResolver() : null;
  const resolve = opts.resolve || (central ? registry.resolve : (id) => id === only ? root : null);
  const list = opts.list || (central ? registry.list : () => [{ id: only, name: path19.basename(root), root }]);
  const assets = assetDir("dashboard");
  const clients = /* @__PURE__ */ new Map();
  const files = ["markdown.js", "summary.js", "board-model.js", "economics-model.js", "board.html", "board.js", "drawer.js", "economics.js", "board.css", "nav.js", "projects.js", "shell.js", "icons.js", "agents.js"];
  const missing = { error: "not found" };
  const send = (res, code, body, type = "application/json") => {
    res.writeHead(code, {
      "content-type": `${type}; charset=utf-8`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy": "default-src 'self'; frame-ancestors 'none'"
    });
    res.end(type === "application/json" ? JSON.stringify(body) : body);
  };
  const authorized = (req, url) => {
    const given = Buffer.from(String(req.headers["x-factory-token"] || req.method === "GET" && url.searchParams.get("t") || ""));
    const want = Buffer.from(token);
    return given.length === want.length && crypto6.timingSafeEqual(given, want);
  };
  const states = /* @__PURE__ */ new Map();
  const statesOf = (scope) => states.get(scope) ?? states.set(scope, /* @__PURE__ */ new Map()).get(scope);
  let liveCache = { at: 0, projects: [] };
  const liveProjects = () => {
    if (Date.now() - liveCache.at >= tickMs) liveCache = { at: Date.now(), projects: list().filter((p) => folderExists(p.root) && idsWhere(p.root, LIVE).length) };
    return liveCache.projects;
  };
  const trackedOf = (scope) => {
    if (scope === "single") return [{ id: only, root }];
    if (scope === "all") return liveProjects();
    const dir = resolve(scope);
    return dir && folderExists(dir) ? [{ id: scope, root: dir }] : [];
  };
  const tell = (scope, text2) => {
    for (const [res, s] of clients) if (s === scope) res.write(text2);
  };
  function baseline(scope) {
    if ([...clients.values()].includes(scope)) return;
    const mine = statesOf(scope);
    for (const p of trackedOf(scope)) {
      const probe = { stamp: "", costs: null };
      sweep(p.root, probe);
      mine.set(p.id, Object.assign(mine.get(p.id) ?? { stamp: "", root: p.root }, { costs: probe.costs }));
    }
  }
  function look(scope, id, st) {
    const out = sweep(st.root, st);
    if (!out) return false;
    if (out.changed) tell(scope, `data: changed${central ? `:${id}` : ""}

`);
    if (out.runs.length) tell(scope, `event: cost
data: ${JSON.stringify(central ? { project: id, runs: out.runs } : { runs: out.runs })}

`);
    return true;
  }
  const open = (req, res, scope) => {
    baseline(scope);
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    res.write("retry: 2000\n\n");
    clients.set(res, scope);
    return req.on("close", () => clients.delete(res));
  };
  const stamps = setInterval(() => {
    try {
      const active = new Set(clients.values());
      if (central) {
        for (const scope of [...states.keys()]) if (!active.has(scope)) states.delete(scope);
      }
      for (const scope of active) {
        const mine = statesOf(scope);
        const tracked = trackedOf(scope);
        for (const [id, st] of mine) {
          if (tracked.some((p) => p.id === id)) continue;
          look(scope, id, st);
          mine.delete(id);
        }
        for (const p of tracked) {
          const st = mine.get(p.id) ?? mine.set(p.id, { stamp: "", costs: null, root: p.root }).get(p.id);
          if (!look(scope, p.id, st) && central) mine.delete(p.id);
        }
      }
    } catch {
    }
  }, stampMs);
  const pings = setInterval(() => {
    for (const res of clients.keys()) res.write(": ping\n\n");
  }, pingMs);
  const pending = () => {
    if (!clients.size) return [];
    const scopes = new Set(clients.values());
    const projects = !central ? [{ id: only, root }] : scopes.has("all") ? list() : [...scopes].map((id) => ({ id, root: resolve(id) }));
    const unpriced = (r, id) => {
      try {
        return !readSummary(r, id);
      } catch {
        return false;
      }
    };
    const there = projects.filter((p) => p.root && folderExists(p.root));
    const running = there.flatMap((p) => idsWhere(p.root, ["running"]).map((run) => ({ project: p.id, root: p.root, run })));
    if (running.length) return running;
    return there.flatMap((p) => idsWhere(p.root, ["awaiting_human", "pr_open", "blocked", "failed", "done"]).filter((id) => unpriced(p.root, id)).map((run) => ({ project: p.id, root: p.root, run, once: true })));
  };
  const poller = createPoller({ pending, refresh: opts.refresh, tickMs, killMs: opts.killMs, skipMs: opts.skipMs, now: now2 });
  const server = http.createServer((req, res) => {
    const page = req.url.startsWith("/page/");
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || "")) return page ? refusePage(res, 403, "bad host") : send(res, 403, { error: "bad host" });
    if (page) {
      try {
        return servePage(req, res, { token, resolve, readFile: opts.readFile });
      } catch {
        return refusePage(res, 404, "not found");
      }
    }
    try {
      const url = new URL(req.url, "http://localhost");
      const raw = url.pathname.split("/").filter(Boolean);
      let parts = null;
      try {
        parts = raw.map(decodeURIComponent);
      } catch {
      }
      if ((raw[0] === "api" || parts?.[0] === "api") && !authorized(req, url)) return send(res, 401, { error: "missing or wrong token" });
      if (!parts) return send(res, 404, missing);
      if (central && parts[1] === "events" && parts[0] === "api" && parts.length === 2 && req.method === "GET") return open(req, res, "all");
      if (parts[0] !== "api") {
        const name = parts[0] || "board.html";
        if (parts.length > 1 || !files.includes(name)) return send(res, 404, missing);
        return send(res, 200, fs19.readFileSync(path19.join(assets, name)), TYPES2[path19.extname(name)]);
      }
      if (parts[1] === "projects") {
        if (req.method !== "GET" || parts.length > 3 || parts.length === 3 && parts[2] !== "economics") return send(res, 404, missing);
        if (parts[2]) return send(res, 200, allEconomics(list()));
        const at2 = now2();
        const projects = list().map((p) => projectSummary(p, at2));
        return send(res, 200, central ? { mode: "central", server_now: at2.toISOString(), projects } : { mode: "single", projects });
      }
      const prefixed = parts[1] === "p";
      if (!prefixed && central) return send(res, 404, missing);
      const id = prefixed ? parts[2] : only;
      const rest = parts.slice(prefixed ? 3 : 1);
      if (!isProjectId(id)) return send(res, 404, missing);
      const dir = resolve(id);
      if (!dir) return send(res, 404, missing);
      if ((prefixed || central) && !folderExists(dir)) return send(res, 404, { error: "project unavailable" });
      if (req.method === "POST") {
        if (rest[0] !== "gates" || rest.length !== 3) return send(res, 404, missing);
        let body = "";
        req.on("data", (c) => {
          body += c;
          if (body.length > 2e4) req.destroy();
        });
        req.on("end", () => {
          try {
            const { decision, comment, version } = JSON.parse(body || "{}");
            if (decision === "reject" && !String(comment ?? "").trim()) return send(res, 400, { error: "comment required" });
            const run = loadRun(dir, rest[1]);
            if (version !== void 0 && readGate(dir, run.id, rest[2])?.status === "pending" && version !== gateVersion(dir, run.id, rest[2])) {
              return send(res, 409, { error: "the document changed since you opened it; reload and read it again" });
            }
            const gate = decideGate(dir, run.id, rest[2], decision, { by: "dashboard", comment: String(comment || "") });
            send(res, 200, { gate, resumed: resume(dir, run, central) });
          } catch (e) {
            send(res, 400, { error: e.message });
          }
        });
        return;
      }
      if (rest[0] === "events") return open(req, res, central ? id : "single");
      if (rest[0] === "sandbox") return send(res, 200, containers(dir));
      if (rest[0] === "runs" && rest.length === 1) return send(res, 200, overview(dir));
      if (rest[0] === "board" && rest.length === 1) return send(res, 200, buildBoard(dir, { now: now2(), poller: poller.view(id), refreshOf: (run) => poller.refreshOf(id, run) }));
      if (rest[0] === "economics" && rest.length === 1) return send(res, 200, buildEconomics(dir));
      if (rest[0] === "runs" && rest.length === 2) return send(res, 200, { ...detail(dir, rest[1], { project: id, token }), board: boardOf(dir, rest[1], now2(), (run) => poller.refreshOf(id, run)) });
      if (rest[0] === "runs" && rest[2] === "agents") {
        if (rest.length !== 4 || !isAgentId(rest[3])) return send(res, 404, missing);
        const one = agentDetail(dir, rest[1], rest[3], now2());
        return one ? send(res, 200, one) : send(res, 404, missing);
      }
      if (rest[0] === "runs" && rest[2] === "artifact") {
        const run = loadRun(dir, rest[1]);
        if (url.searchParams.has("doc")) {
          const text2 = repositoryDoc(dir, run, url.searchParams.get("doc"));
          return text2 === null ? send(res, 404, missing) : send(res, 200, text2, "text/plain");
        }
        const file = confined(runDir(dir, run.id), url.searchParams.get("path"));
        if (!file) return send(res, 404, missing);
        return send(res, 200, tail(file, Number(url.searchParams.get("tail")) || 0), "text/plain");
      }
      return send(res, 404, missing);
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  });
  const stop = () => {
    clearInterval(stamps);
    clearInterval(pings);
    poller.stop();
  };
  const close = server.close.bind(server);
  server.close = (cb) => {
    stop();
    return close(cb);
  };
  server.on("close", stop);
  return { server, token };
}
function listen(server, port, token, onListening) {
  server.on("error", (e) => {
    console.error(e.code === "EADDRINUSE" ? `port ${port} is in use; pass --port <n>` : e.message);
    process.exit(1);
  });
  server.listen(port, "127.0.0.1", () => {
    const address = `http://localhost:${server.address().port}/?t=${token}`;
    onListening?.(address);
    console.log(`factory dashboard: ${address}`);
  });
}
function serve(root, port = 4747) {
  const { server, token } = createServer(root);
  listen(server, port, token, (address) => writeJson(path19.join(root, ".factory", "dashboard.json"), { url: address, pid: process.pid }));
}
function serveAll(port = 4747) {
  readRegistry();
  const { server, token } = createServer(null, void 0, { central: true });
  listen(server, port, token);
}

// core/factoryctl/bin/factoryctl.mjs
var HELP = `factoryctl: state, gates and sandbox for the software factory

  config resolve                      print the merged configuration
  config paths                        mode (private or team) and where the policy files are
  init-scan | init-write --answers <file|json> | labels create | doctor
  init-mode team                      make a private setup committable; commits nothing
  run new (--task <text> | --issue <n>) [--unattended] [--arch|--no-arch]
  run next | show | list | use <id> | park | sync | trigger <name> | block <reason>
  run retry                           continue a blocked run (a human confirms)
  run policy accept                   accept a charter or config changed during the run (a human confirms)
  run stage start|end <stage> [--status ok|fail|skipped] [--note <text>]
  run set key=value ...               arch_needed, slices, pr, approved_paths
  check-stop
  cost [--run <id>] [--json] [--force]  tokens and USD of a run, by stage, agent and model
  report [--json] [--since <date>] [--reprice]  cost of every recorded run
  gate request|status|wait|decide <name> [approve|reject] [--comment <t>] [--timeout <sec>]
  gates fast|full|deep                quality gates, ends with the FACTORY_GATES line
  revise --pr <n> | --run <id>        queue the revise stage for a factory PR or local branch
  claim | diff | revert-check | verdict <verify|critique> ACCEPT|REJECT --findings <text>
  sandbox build|deps|exec|ps|shell|clean [-- <command>]
  event <type> --data <json>
  projects add [--path <dir>] | list [--json] | remove <id>   repositories the central dashboard serves
  status | dashboard [--port <n>] [--all] | hook <event> [--harness antigravity]

Every run command accepts --run <id>; the default is the current run.`;
var print = (v) => console.log(typeof v === "string" ? v : JSON.stringify(v, null, 2));
var answersFrom = (value) => {
  if (!value || value === true) return {};
  const text2 = fs20.existsSync(value) ? fs20.readFileSync(value, "utf8") : value;
  return JSON.parse(text2);
};
function snapshot(root, id) {
  try {
    refreshCost(root, id, { waitMs: 0 });
  } catch (e) {
    console.error(`warning: cost refresh failed: ${e.message}`);
  }
}
function settle(root, opts) {
  try {
    for (const e of settleLedger(root, opts).errors) console.error(`warning: ledger step failed for run ${e.run}: ${e.message}`);
  } catch (e) {
    console.error(`warning: ledger step failed: ${e.message}`);
  }
}
var usd = (v) => typeof v === "number" ? `$${v.toFixed(4)}` : "$n/a";
var assumedLine = (a) => `assumed: ${a.replace(/\.cache_read$/, "")} cache_read rate is assumed (0.1x input)`;
var notes = (d) => [
  ...d.unpriced.length ? [`unpriced: ${d.unpriced.join(", ")}  (tokens counted, cost not in the total)`] : [],
  ...d.assumed.map(assumedLine),
  ...d.problems.length ? ["problems:", ...d.problems.map((p) => `  - ${p}`)] : []
];
function costText(run, s, refresh) {
  const t = s.tokens;
  const group = (title, map) => [`by ${title}:`, ...Object.entries(map).map(([k, v]) => `  ${k}  ${v.messages} messages  ${usd(v.usd)}`)];
  return [
    `run ${run.id} (${run.status})`,
    `coverage: ${s.coverage}  transcripts: ${s.transcripts}  messages: ${s.messages}  malformed lines skipped: ${s.skipped_lines.malformed}`,
    `tokens: input ${t.input}, output ${t.output}, cache read ${t.cache_read}, cache write 5m ${t.cache_write_5m}, cache write 1h ${t.cache_write_1h}`,
    `cost: ${usd(s.usd)}  (prices as of ${s.as_of})`,
    ...group("stage", s.by_stage),
    ...group("agent", s.by_agent),
    ...group("model", s.by_model),
    ...notes(s),
    `refresh: ${refresh}`
  ];
}
function reportText(d) {
  const out = [`cost report (prices as of ${d.as_of}${d.repriced ? ", repriced" : ""})`];
  if (!d.runs.length) return [...out, "no runs recorded yet"];
  for (const r of d.runs) out.push(`${r.run}  ${r.status}  ${r.coverage}  ${r.messages} messages  ${usd(r.usd)}  ${r.task.slice(0, 40)}`);
  const t = d.totals;
  return [...out, `total: ${t.runs} runs (${t.settled} settled, ${t.unsettled} unsettled), ${usd(t.usd)}, ${t.runs_without_cost} without cost data`, ...notes(d)];
}
function statusText2(root) {
  const cfg = loadConfig(root);
  syncRuns(root);
  settle(root);
  const all = listRuns(root);
  const line = (r, extra = "") => `  ${r.id}  ${r.task.slice(0, 60)}${extra}`;
  const gated = all.filter((r) => r.status === "awaiting_human");
  const prs = all.filter((r) => r.status === "pr_open");
  const out = ["NEEDS YOU"];
  for (const r of gated) {
    const changed = changedPolicy(root, r);
    out.push(line(r, changed.length ? `  \u2192 policy changed (${changed.join(", ")}): review it, then run policy accept --run ${r.id}` : `  \u2192 approve gate "${r.stages.find((s) => s.status === "gated")?.id}"`));
  }
  for (const r of prs) out.push(line(r, `  \u2192 review ${r.pr}${r.review ? ` (${r.review})` : ""}`));
  if (!gated.length && !prs.length) out.push("  nothing");
  out.push("", `REVIEW QUEUE ${prs.length}/${cfg.limits.review_queue_max}${prs.length >= cfg.limits.review_queue_max ? "  FULL: new work is refused" : ""}`);
  for (const [title, status] of [["RUNNING", ["running"]], ["BLOCKED OR FAILED", ["blocked", "failed"]]]) {
    const list = all.filter((r) => status.includes(r.status));
    if (list.length) out.push("", title, ...list.map((r) => line(r, r.reason ? `  (${r.reason})` : "")));
  }
  return out.join("\n");
}
async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data;
}
async function main(argv) {
  const { _: [cmd, sub, ...more], flags, rest } = parseArgs(argv);
  if (!cmd || cmd === "help" || flags.help) return print(HELP);
  if (cmd === "hook") {
    let result = { stdout: flags.harness === "antigravity" ? "{}" : "", stderr: "", code: 0 };
    let payload = {};
    try {
      payload = JSON.parse(await readStdin() || "{}");
      result = handleHook(sub, payload, flags.harness);
    } catch (e) {
      const risky = sub === "PreToolUse" && /pr\s+merge|push\s.*(--force|-f\b)/.test(JSON.stringify(payload));
      if (risky) {
        result = flags.harness === "antigravity" ? { stdout: JSON.stringify({ decision: "deny", reason: `factory guard error: ${e.message}` }), stderr: "", code: 0 } : { stdout: "", stderr: `factory guard error: ${e.message}`, code: 2 };
      }
    }
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.code;
    return;
  }
  const root = repoRoot();
  const runId = typeof flags.run === "string" ? flags.run : currentId(root);
  const run = () => loadRun(root, runId);
  const maybeRun = () => runId && fs20.existsSync(runDir(root, runId)) ? run() : null;
  switch (cmd) {
    case "config":
      return print(sub === "paths" ? configPaths(root) : loadConfig(root));
    case "init-mode":
      if (sub !== "team") throw new FactoryError("usage: init-mode team");
      return print(initTeam(root));
    case "init-scan":
      return print(scan(root));
    case "init-write": {
      const report = write(root, answersFrom(flags.answers));
      try {
        addProject(root);
      } catch (e) {
        console.error(`warning: could not register this repository in ${registryFile()}: ${e.reason ?? e.message}`);
      }
      return print(report);
    }
    case "projects":
      return print(projectsCommand(sub, more, flags));
    case "labels":
      return print(createLabels(root));
    case "doctor": {
      const report = doctor(root);
      for (const c of report.checks) print(`${c.ok ? "ok  " : c.required ? "FAIL" : "warn"}  ${c.name}: ${c.detail}`);
      process.exitCode = report.ok ? 0 : 2;
      return;
    }
    case "status":
      return print(statusText2(root));
    case "dashboard":
      if (flags.all) return serveAll(flags.port ? Number(flags.port) : 4747);
      return serve(root, flags.port ? Number(flags.port) : loadConfig(root).dashboard.port);
    case "run": {
      if (sub === "new") {
        const stop = checkStop(root);
        settle(root);
        if (stop.length) throw new FactoryError(`STOP: ${stop.join("; ")}`, 2);
        requirePolicy(root, { unattended: !!flags.unattended });
        const created = newRun(root, {
          task: typeof flags.task === "string" ? flags.task : more[0],
          issue: flags.issue ? Number(String(flags.issue).replace("#", "")) : void 0,
          unattended: !!flags.unattended,
          arch: flags.arch ? true : flags["no-arch"] ? false : void 0
        });
        return print({ run: created.id, run_dir: runDir(root, created.id), task: created.task, issue: created.issue });
      }
      if (sub === "list") return print(listRuns(root).map((r) => ({ id: r.id, status: r.status, task: r.task, pr: r.pr })));
      if (sub === "use") {
        setCurrent(root, more[0]);
        return print(`current run: ${more[0]}`);
      }
      if (sub === "policy" && more[0] === "accept") {
        const files = acceptPolicy(root, run());
        return print(files.length ? `policy accepted: ${files.join(", ")}` : "policy unchanged");
      }
      if (sub === "sync") {
        syncRuns(root);
        settle(root);
        return print("synced");
      }
      if (sub === "show") return print(run());
      if (sub === "next") {
        const r = run();
        print(nextAction(root, r));
        snapshot(root, r.id);
        return;
      }
      if (sub === "trigger") return print(nextAction(root, trigger(root, run(), more[0])));
      if (sub === "block") return print(block(root, run(), more.join(" ") || "blocked"));
      if (sub === "retry") {
        const r = retry(root, run());
        return print(nextAction(root, r));
      }
      if (sub === "park") {
        const r = run();
        r.status = "awaiting_human";
        saveRun(root, r);
        addEvent(root, r.id, "run.parked", {});
        return print("parked");
      }
      if (sub === "stage") {
        const [op, id] = more;
        if (op === "start") return print(startStage(root, run(), id));
        if (op === "end") {
          const r = endStage(root, run(), id, { status: flags.status || "ok", note: typeof flags.note === "string" ? flags.note : "" });
          print({ status: r.status, reason: r.reason, stage: r.stages.find((s) => s.id === id).status });
          snapshot(root, r.id);
          return;
        }
      }
      if (sub === "set") {
        const r = run();
        for (const pair of more) {
          const [key, ...v] = pair.split("=");
          const value = v.join("=");
          if (key === "arch_needed") r.arch_needed = r.arch_override ?? value === "true";
          else if (key === "slices") r.slices = Math.max(1, Math.min(20, Number(value) || 1));
          else if (key === "pr") r.pr = value;
          else if (key === "approved_paths") r.approved_paths = value.split(",").filter(Boolean);
          else throw new FactoryError(`cannot set ${key}`);
        }
        saveRun(root, r);
        addEvent(root, r.id, "run.set", { values: more });
        return print({ arch_needed: r.arch_needed, slices: r.slices, pr: r.pr });
      }
      break;
    }
    case "revise": {
      if (!flags.pr && typeof flags.run !== "string") throw new FactoryError("usage: revise --pr <number> | revise --run <id>");
      const r = flags.pr ? revisePr(root, flags.pr, { unattended: !!flags.unattended, beforeCreate: () => requirePolicy(root, { unattended: !!flags.unattended }) }) : reviseLocal(root, flags.run);
      return print(nextAction(root, r));
    }
    case "check-stop": {
      const current = maybeRun();
      const reasons = checkStop(root, current);
      settle(root);
      print(reasons.length ? `STOP: ${reasons.join("; ")}` : "ok");
      process.exitCode = reasons.length ? 2 : 0;
      if (current) snapshot(root, current.id);
      return;
    }
    case "cost": {
      const res = refreshCost(root, runId, { force: !!flags.force, waitMs: 3e3 });
      if (res.status === "busy") throw new FactoryError(`cost refresh for run ${res.run} is busy (another process holds cost/refresh.lock); try again`);
      const summary = readSummary(root, res.run);
      if (flags.json) return print({ ...summary, refresh: res.status });
      const lines3 = costText(run(), summary, res.status);
      if (res.status === "kept") lines3.push(`kept the stored summary: ${res.reason === "missing_transcript" ? "a transcript file is no longer there" : "the new scan found fewer messages or transcripts than the stored one"}; run cost --force to replace it`);
      return print(lines3.join("\n"));
    }
    case "report": {
      if (flags.since !== void 0 && Number.isNaN(Date.parse(flags.since))) throw new FactoryError("--since must be a date such as 2026-11-03");
      try {
        syncRuns(root);
      } catch (e) {
        console.error(`warning: sync failed: ${e.message}`);
      }
      settle(root, { backfill: true });
      const data = reportData(root, { since: flags.since ?? null, reprice: !!flags.reprice });
      return print(flags.json ? data : reportText(data).join("\n"));
    }
    case "gate": {
      const [name, decision] = more;
      const r = run();
      if (sub === "request") return print(requestGate(root, r, name, typeof flags.artifact === "string" ? flags.artifact : void 0));
      if (sub === "status") return print(readGate(root, r.id, name) || { status: "none" });
      if (sub === "decide") return print(decideGate(root, r.id, name, decision, { by: flags.by || "chat", comment: typeof flags.comment === "string" ? flags.comment : "" }));
      if (sub === "wait") {
        const deadline = Date.now() + (Number(flags.timeout) || 3600) * 1e3;
        for (; ; ) {
          const gate = readGate(root, r.id, name);
          if (!gate) throw new FactoryError(`no gate ${name}`);
          if (gate.status !== "pending") {
            print(gate);
            process.exitCode = gate.status === "approved" ? 0 : 3;
            return;
          }
          if (Date.now() > deadline) {
            print("timeout");
            process.exitCode = 4;
            return;
          }
          await new Promise((res) => setTimeout(res, 2e3));
        }
      }
      break;
    }
    case "gates": {
      const result = runGates(root, sub || "full", maybeRun());
      print(result.line);
      process.exitCode = result.status === "GREEN" ? 0 : result.status === "RED" ? 1 : 2;
      return;
    }
    case "claim": {
      const r = claim(root, run());
      return print({ branch: r.branch, worktree: r.worktree, base: r.base, adr: r.adr });
    }
    case "diff": {
      const r = run();
      const cfg = loadConfig(root);
      const files = changedFiles(root, r);
      return print({
        base: r.base,
        worktree: r.worktree,
        files,
        non_test_lines: diffLines(r, cfg),
        changed_existing_tests: files.filter((f) => matchAny(f, cfg.paths.tests) && git(r.worktree, ["cat-file", "-e", `${r.base}:${f}`], { allowFail: true }) !== null),
        protected: files.filter((f) => matchAny(f, cfg.paths.protected)),
        load_bearing: files.filter((f) => matchAny(f, cfg.paths.load_bearing))
      });
    }
    case "revert-check": {
      const result = revertCheck(root, run());
      print(`REVERT_CHECK: ${result.result} (${result.detail})`);
      process.exitCode = ["PASS", "N/A"].includes(result.result) ? 0 : 1;
      return;
    }
    case "verdict":
      return print(recordVerdict(root, run(), sub, String(more[0]).toUpperCase(), typeof flags.findings === "string" ? flags.findings : ""));
    case "sandbox": {
      const cfg = loadConfig(root);
      const r = maybeRun();
      const workdir = workdirOf(root, r);
      if (sub === "build") return print(buildImage(root, workdir));
      if (sub === "deps") return print(installDeps(root, cfg, workdir, { force: !!flags.force, runId: r?.id }));
      if (sub === "ps") return print(containers(root));
      if (sub === "clean") return print(clean(root));
      if (sub === "shell") return print(`docker run --rm -it -v '${workdir}:/workspace' -w /workspace ${buildImage(root, workdir).tag} sh`);
      if (sub === "exec") {
        if (!rest.length) throw new FactoryError("usage: sandbox exec -- <command>");
        const mode = executionMode(cfg);
        if (mode === "unavailable") throw new FactoryError("Docker is required but unavailable", 2);
        const res = execute(root, cfg, rest.join(" "), { workdir, mode, runId: r?.id });
        process.exitCode = res.code;
        return;
      }
      break;
    }
    case "event": {
      const r = run();
      addEvent(root, r.id, sub, flags.data ? JSON.parse(flags.data) : {});
      return print("ok");
    }
  }
  throw new FactoryError(`unknown command: ${[cmd, sub].filter(Boolean).join(" ")}

${HELP}`);
}
main(process.argv.slice(2)).catch((e) => {
  console.error(e instanceof FactoryError ? e.message : e.stack);
  process.exitCode = e.exitCode || 1;
});
