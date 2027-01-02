// Minimal, standards-compliant glTF 2.0 binary (.glb) writer for Node build scripts.
// Supports node hierarchies, PBR metallicRoughness materials, embedded PNG textures,
// vertex colors, UVs, normals, indices, Skins (JOINTS_0/WEIGHTS_0/inverseBindMatrices),
// and Animations (translation/rotation/scale channels).
import fs from 'node:fs';
import zlib from 'node:zlib';

function pad4(buf, byteVal = 0) {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  const pad = Buffer.alloc(4 - rem, byteVal);
  return Buffer.concat([buf, pad]);
}

// Pure-Node RGBA -> PNG encoder (zero native deps)
export function encodePNG(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filter None
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (b) => {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const body = Buffer.concat([typeBuf, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export class GLBBuilder {
  constructor() {
    this.json = {
      asset: { version: '2.0', generator: 'nightfall-dead-city-builder' },
      scene: 0,
      scenes: [{ nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      textures: [],
      images: [],
      samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
      accessors: [],
      bufferViews: [],
      buffers: [],
    };
    this.chunks = [];
    this.byteLength = 0;
  }

  _appendBytes(buf, target = undefined) {
    const alignedOffset = (this.byteLength + 3) & ~3;
    if (alignedOffset > this.byteLength) {
      const gap = Buffer.alloc(alignedOffset - this.byteLength, 0);
      this.chunks.push(gap);
      this.byteLength = alignedOffset;
    }
    const offset = this.byteLength;
    this.chunks.push(buf);
    this.byteLength += buf.length;
    const bv = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target !== undefined) bv.target = target;
    const idx = this.json.bufferViews.length;
    this.json.bufferViews.push(bv);
    return idx;
  }

  addAccessor(typedArray, type, componentType, target = undefined, computeMinMax = false) {
    const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const bvIdx = this._appendBytes(buf, target);
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const count = typedArray.length / comps;
    const acc = { bufferView: bvIdx, componentType, count, type };
    if (computeMinMax && (type === 'VEC3' || type === 'SCALAR')) {
      const min = new Array(comps).fill(Infinity);
      const max = new Array(comps).fill(-Infinity);
      for (let i = 0; i < typedArray.length; i += comps) {
        for (let c = 0; c < comps; c++) {
          const v = typedArray[i + c];
          if (v < min[c]) min[c] = v;
          if (v > max[c]) max[c] = v;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const idx = this.json.accessors.length;
    this.json.accessors.push(acc);
    return idx;
  }

  addTexturePNG(pngBuffer, name = 'tex', wrap = 10497) {
    const bvIdx = this._appendBytes(pngBuffer);
    const imgIdx = this.json.images.length;
    this.json.images.push({ name, bufferView: bvIdx, mimeType: 'image/png' });
    let samplerIdx = this.json.samplers.findIndex((s) => s.wrapS === wrap && s.wrapT === wrap);
    if (samplerIdx === -1) {
      samplerIdx = this.json.samplers.length;
      this.json.samplers.push({ magFilter: 9729, minFilter: 9987, wrapS: wrap, wrapT: wrap });
    }
    const texIdx = this.json.textures.length;
    this.json.textures.push({ sampler: samplerIdx, source: imgIdx, name });
    return texIdx;
  }

  addMaterial(opts = {}) {
    const pbr = {
      baseColorFactor: opts.color ?? [1, 1, 1, 1],
      metallicFactor: opts.metalness ?? 0.0,
      roughnessFactor: opts.roughness ?? 0.7,
    };
    if (opts.baseColorTex !== undefined) pbr.baseColorTexture = { index: opts.baseColorTex };
    if (opts.mrTex !== undefined) pbr.metallicRoughnessTexture = { index: opts.mrTex };
    const mat = {
      name: opts.name ?? `mat_${this.json.materials.length}`,
      pbrMetallicRoughness: pbr,
    };
    if (opts.normalTex !== undefined) {
      mat.normalTexture = { index: opts.normalTex, scale: opts.normalScale ?? 1.0 };
    }
    if (opts.emissive !== undefined) mat.emissiveFactor = opts.emissive;
    if (opts.emissiveTex !== undefined) mat.emissiveTexture = { index: opts.emissiveTex };
    if (opts.alphaMode) mat.alphaMode = opts.alphaMode;
    if (opts.doubleSided) mat.doubleSided = true;
    const idx = this.json.materials.length;
    this.json.materials.push(mat);
    return idx;
  }

  // geometry is a Three.js BufferGeometry (non-indexed or indexed)
  addPrimitive(geometry, materialIdx) {
    const attrs = {};
    const pos = geometry.getAttribute('position');
    attrs.POSITION = this.addAccessor(new Float32Array(pos.array), 'VEC3', 5126, 34962, true);
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    const norm = geometry.getAttribute('normal');
    attrs.NORMAL = this.addAccessor(new Float32Array(norm.array), 'VEC3', 5126, 34962);
    const uv = geometry.getAttribute('uv');
    if (uv) attrs.TEXCOORD_0 = this.addAccessor(new Float32Array(uv.array), 'VEC2', 5126, 34962);
    const col = geometry.getAttribute('color');
    if (col) attrs.COLOR_0 = this.addAccessor(new Float32Array(col.array), 'VEC3', 5126, 34962);
    const si = geometry.getAttribute('skinIndex');
    if (si) {
      const arr = new Uint16Array(si.array.length);
      for (let i = 0; i < si.array.length; i++) arr[i] = si.array[i];
      attrs.JOINTS_0 = this.addAccessor(arr, 'VEC4', 5123, 34962);
    }
    const sw = geometry.getAttribute('skinWeight');
    if (sw) attrs.WEIGHTS_0 = this.addAccessor(new Float32Array(sw.array), 'VEC4', 5126, 34962);

    const prim = { attributes: attrs, material: materialIdx };
    const idx = geometry.getIndex();
    if (idx) {
      const maxVal = idx.array.reduce((m, v) => (v > m ? v : m), 0);
      if (maxVal > 65535) {
        prim.indices = this.addAccessor(new Uint32Array(idx.array), 'SCALAR', 5125, 34963);
      } else {
        prim.indices = this.addAccessor(new Uint16Array(idx.array), 'SCALAR', 5123, 34963);
      }
    }
    return prim;
  }

  addMesh(name, primitives) {
    const idx = this.json.meshes.length;
    this.json.meshes.push({ name, primitives });
    return idx;
  }

  addNode(nodeObj, isRoot = false) {
    const idx = this.json.nodes.length;
    this.json.nodes.push(nodeObj);
    if (isRoot) this.json.scenes[0].nodes.push(idx);
    return idx;
  }

  addSkin(name, jointNodeIndices, inverseBindMatricesFloat32, skeletonRootIdx) {
    if (!this.json.skins) this.json.skins = [];
    const ibmAcc = this.addAccessor(inverseBindMatricesFloat32, 'MAT4', 5126);
    const idx = this.json.skins.length;
    this.json.skins.push({
      name,
      joints: jointNodeIndices,
      inverseBindMatrices: ibmAcc,
      skeleton: skeletonRootIdx,
    });
    return idx;
  }

  addAnimation(name, channels) {
    // channels: [{ nodeIdx, path: 'rotation'|'translation'|'scale', times: Float32Array, values: Float32Array, interpolation }]
    if (!this.json.animations) this.json.animations = [];
    const samplers = [];
    const gltfChannels = [];
    for (const ch of channels) {
      const input = this.addAccessor(ch.times, 'SCALAR', 5126, undefined, true);
      const valType = ch.path === 'rotation' ? 'VEC4' : 'VEC3';
      const output = this.addAccessor(ch.values, valType, 5126);
      const sIdx = samplers.length;
      samplers.push({ input, output, interpolation: ch.interpolation || 'LINEAR' });
      gltfChannels.push({ sampler: sIdx, target: { node: ch.nodeIdx, path: ch.path } });
    }
    this.json.animations.push({ name, samplers, channels: gltfChannels });
  }

  save(outPath) {
    if (this.byteLength === 0) {
      delete this.json.buffers;
      delete this.json.bufferViews;
      delete this.json.accessors;
    } else {
      const alignedLen = (this.byteLength + 3) & ~3;
      if (alignedLen > this.byteLength) {
        this.chunks.push(Buffer.alloc(alignedLen - this.byteLength, 0));
        this.byteLength = alignedLen;
      }
      this.json.buffers = [{ byteLength: this.byteLength }];
    }
    if (!this.json.textures.length) {
      delete this.json.textures;
      delete this.json.images;
      delete this.json.samplers;
    }
    if (!this.json.materials.length) delete this.json.materials;
    if (!this.json.meshes.length) delete this.json.meshes;

    const jsonBuf = pad4(Buffer.from(JSON.stringify(this.json), 'utf8'), 0x20);
    const binBuf = Buffer.concat(this.chunks);
    const totalLen = 12 + 8 + jsonBuf.length + (binBuf.length ? 8 + binBuf.length : 0);

    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); // 'glTF'
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(totalLen, 8);

    const jsonHdr = Buffer.alloc(8);
    jsonHdr.writeUInt32LE(jsonBuf.length, 0);
    jsonHdr.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

    const parts = [header, jsonHdr, jsonBuf];
    if (binBuf.length) {
      const binHdr = Buffer.alloc(8);
      binHdr.writeUInt32LE(binBuf.length, 0);
      binHdr.writeUInt32LE(0x004e4942, 4); // 'BIN\0'
      parts.push(binHdr, binBuf);
    }

    fs.writeFileSync(outPath, Buffer.concat(parts));
    return totalLen;
  }
}
