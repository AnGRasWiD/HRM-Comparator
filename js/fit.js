/*
 * HRM Comparator — FIT (Flexible and Interoperable Data Transfer) decoder.
 *
 * A small, self-contained binary reader for the subset of the FIT format needed
 * to compare heart-rate charts: the `record` messages (timestamp, position,
 * altitude, distance, heart rate). It has no dependencies and works both in the
 * browser and in Node (for tests).
 *
 * Only the record stream is extracted; lap/session summaries are ignored on
 * purpose — the charts are built from the raw samples anyway.
 */
(function (global) {
  'use strict';

  // FIT epoch is 1989-12-31T00:00:00Z; FIT timestamps count seconds from there.
  const FIT_EPOCH_SEC = 631065600;

  // GPS positions are stored in semicircles: degrees = value * (180 / 2^31).
  const SEMICIRCLE_TO_DEG = 180 / 2147483648;

  // Base type id (base type byte & 0x1F) -> size and invalid sentinel.
  const BASE_TYPES = {
    0x00: { size: 1, invalid: 0xff },                     // enum
    0x01: { size: 1, invalid: 0x7f, signed: true },       // sint8
    0x02: { size: 1, invalid: 0xff },                     // uint8
    0x03: { size: 2, invalid: 0x7fff, signed: true },     // sint16
    0x04: { size: 2, invalid: 0xffff },                   // uint16
    0x05: { size: 4, invalid: 0x7fffffff, signed: true }, // sint32
    0x06: { size: 4, invalid: 0xffffffff },               // uint32
    0x07: { size: 1, string: true },                      // string
    0x08: { size: 4, float: true },                       // float32
    0x09: { size: 8, float: true },                       // float64
    0x0a: { size: 1, invalid: 0x00 },                     // uint8z
    0x0b: { size: 2, invalid: 0x00 },                     // uint16z
    0x0c: { size: 4, invalid: 0x00 },                     // uint32z
    0x0d: { size: 1, invalid: 0xff },                     // byte
    0x0e: { size: 8, signed: true },                      // sint64
    0x0f: { size: 8 },                                    // uint64
    0x10: { size: 8, invalid: 0x00 },                     // uint64z
  };

  const MESG_NUM_RECORD = 20;
  const FIELD_TIMESTAMP = 253;

  // record field numbers (from the global FIT profile).
  const F = {
    POS_LAT: 0,
    POS_LON: 1,
    ALTITUDE: 2,
    HEART_RATE: 3,
    DISTANCE: 5,
    ENHANCED_ALTITUDE: 78,
  };

  function toBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    throw new Error('fit: unsupported input type');
  }

  /** True when the buffer carries the ".FIT" signature at offset 8. */
  function isFit(input) {
    const b = toBytes(input);
    return (
      b.length >= 12 &&
      b[8] === 0x2e && b[9] === 0x46 && b[10] === 0x49 && b[11] === 0x54
    );
  }

  /** Reads one scalar value; returns null for unknown types. */
  function readValue(view, pos, size, baseType, littleEndian) {
    const type = BASE_TYPES[baseType & 0x1f];
    if (!type) return null;

    if (type.string) {
      let s = '';
      for (let i = 0; i < size; i++) {
        const c = view.getUint8(pos + i);
        if (c === 0) break;
        s += String.fromCharCode(c);
      }
      return s;
    }

    switch (baseType & 0x1f) {
      case 0x00: case 0x02: case 0x0a: case 0x0d: return view.getUint8(pos);
      case 0x01: return view.getInt8(pos);
      case 0x03: return view.getInt16(pos, littleEndian);
      case 0x04: case 0x0b: return view.getUint16(pos, littleEndian);
      case 0x05: return view.getInt32(pos, littleEndian);
      case 0x06: case 0x0c: return view.getUint32(pos, littleEndian);
      case 0x08: return view.getFloat32(pos, littleEndian);
      case 0x09: return view.getFloat64(pos, littleEndian);
      case 0x0e: return Number(view.getBigInt64(pos, littleEndian));
      case 0x0f: case 0x10: return Number(view.getBigUint64(pos, littleEndian));
      default: return null;
    }
  }

  /** True when a raw value equals the base type's "invalid" sentinel. */
  function isInvalid(baseType, value) {
    const type = BASE_TYPES[baseType & 0x1f];
    if (!type) return false;
    if (type.float) return value !== value; // all-ones float is NaN
    if (type.invalid === undefined) return false;
    return value === type.invalid;
  }

  /** Reads a definition message and stores it under its local message type. */
  function readDefinition(bytes, view, pos, localType, hasDeveloper, defs) {
    pos += 1; // reserved byte
    const bigEndian = view.getUint8(pos) === 1;
    pos += 1;
    const littleEndian = !bigEndian;
    const globalNum = view.getUint16(pos, littleEndian);
    pos += 2;
    const numFields = view.getUint8(pos);
    pos += 1;

    const fields = [];
    for (let i = 0; i < numFields; i++) {
      const num = view.getUint8(pos);
      const size = view.getUint8(pos + 1);
      const baseType = view.getUint8(pos + 2);
      pos += 3;
      fields.push({ num, size, baseType });
    }

    let devSize = 0;
    if (hasDeveloper) {
      const numDev = view.getUint8(pos);
      pos += 1;
      for (let i = 0; i < numDev; i++) {
        devSize += view.getUint8(pos + 1);
        pos += 3;
      }
    }

    defs[localType] = { globalNum, littleEndian, fields, devSize };
    return pos;
  }

  /**
   * Reads a data message, appends record points and returns the new position.
   * `compressedTs` is the reconstructed timestamp (FIT seconds) for compressed
   * timestamp records, whose timestamp field is not present on the wire.
   */
  function readDataMessage(bytes, view, pos, def, state, compressedTs) {
    const values = {};

    for (const field of def.fields) {
      if (compressedTs !== null && field.num === FIELD_TIMESTAMP) {
        values[FIELD_TIMESTAMP] = compressedTs;
        continue; // omitted on the wire for compressed timestamp records
      }
      const raw = readValue(view, pos, field.size, field.baseType, def.littleEndian);
      pos += field.size;
      if (raw !== null && !isInvalid(field.baseType, raw)) {
        values[field.num] = raw;
      }
    }
    pos += def.devSize; // developer fields are not decoded

    const ts = values[FIELD_TIMESTAMP];
    if (ts !== undefined) {
      state.lastTimestamp = ts;
      state.lastOffset = ts & 0x1f;
    }

    if (def.globalNum === MESG_NUM_RECORD) {
      state.points.push(recordToPoint(values));
    }
    return pos;
  }

  function recordToPoint(values) {
    const ts = values[FIELD_TIMESTAMP];
    const latS = values[F.POS_LAT];
    const lonS = values[F.POS_LON];
    const eleRaw =
      values[F.ENHANCED_ALTITUDE] !== undefined ? values[F.ENHANCED_ALTITUDE] : values[F.ALTITUDE];

    return {
      time: ts !== undefined ? (ts + FIT_EPOCH_SEC) * 1000 : null,
      lat: latS !== undefined ? latS * SEMICIRCLE_TO_DEG : null,
      lon: lonS !== undefined ? lonS * SEMICIRCLE_TO_DEG : null,
      ele: eleRaw !== undefined ? eleRaw / 5 - 500 : null,
      hr: values[F.HEART_RATE] !== undefined ? values[F.HEART_RATE] : null,
      providedDistance: values[F.DISTANCE] !== undefined ? values[F.DISTANCE] / 100 : null,
    };
  }

  /** Decodes a FIT file and returns raw points shaped like the GPX/TCX readers. */
  function decode(input) {
    const bytes = toBytes(input);
    if (!isFit(bytes)) throw new Error('fit: missing .FIT signature');

    const headerSize = bytes[0];
    if (headerSize < 12 || headerSize > bytes.length) {
      throw new Error('fit: invalid header');
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const dataSize = view.getUint32(4, true);
    const end = Math.min(headerSize + dataSize, bytes.length);

    const defs = new Array(16).fill(null);
    const state = { points: [], lastTimestamp: null, lastOffset: 0 };
    let pos = headerSize;

    while (pos < end) {
      const header = bytes[pos++];

      // Compressed timestamp header: 2-bit local type, 5-bit time offset.
      if (header & 0x80) {
        const localType = (header >> 5) & 0x03;
        const timeOffset = header & 0x1f;
        const def = defs[localType];
        if (!def) break; // undefined local type — cannot continue safely

        let compressedTs = null;
        if (state.lastTimestamp !== null) {
          const last5 = state.lastTimestamp & 0x1f;
          compressedTs =
            timeOffset >= last5
              ? (state.lastTimestamp & ~0x1f) | timeOffset
              : ((state.lastTimestamp & ~0x1f) + 0x20) | timeOffset;
          state.lastTimestamp = compressedTs;
          state.lastOffset = timeOffset;
        }
        pos = readDataMessage(bytes, view, pos, def, state, compressedTs);
        continue;
      }

      const isDefinition = (header & 0x40) !== 0;
      const hasDeveloper = (header & 0x20) !== 0;
      const localType = header & 0x0f;

      if (isDefinition) {
        pos = readDefinition(bytes, view, pos, localType, hasDeveloper, defs);
      } else {
        const def = defs[localType];
        if (!def) break; // data message without a definition — stop
        pos = readDataMessage(bytes, view, pos, def, state, null);
      }
    }

    return state.points;
  }

  const api = { decode, isFit };
  const NS = (global.HRMComparator = global.HRMComparator || {});
  NS.fit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
