export interface ProtoField {
  number: number;
  wire: 0 | 1 | 2 | 5;
  varint: bigint | null;
  bytes: Uint8Array | null;
}

export class ProtobufError extends Error {
  override name = "ProtobufError";
}

export function decodeFields(bytes: Uint8Array): ProtoField[] {
  const fields: ProtoField[] = [];
  let position = 0;
  const readVarint = (): bigint => {
    let result = 0n;
    let shift = 0n;
    for (;;) {
      if (position >= bytes.length) throw new ProtobufError("Truncated varint.");
      const byte = bytes[position++]!;
      result |= BigInt(byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return result;
      shift += 7n;
      if (shift > 63n) throw new ProtobufError("Varint is too long.");
    }
  };
  const take = (length: number): Uint8Array => {
    if (length < 0 || position + length > bytes.length) throw new ProtobufError("Field runs past the end of the message.");
    const slice = bytes.slice(position, position + length);
    position += length;
    return slice;
  };
  while (position < bytes.length) {
    const key = readVarint();
    const number = Number(key >> 3n);
    const wire = Number(key & 7n);
    if (number < 1) throw new ProtobufError("Invalid field number.");
    if (wire === 0) fields.push({ number, wire: 0, varint: readVarint(), bytes: null });
    else if (wire === 2) fields.push({ number, wire: 2, varint: null, bytes: take(Number(readVarint())) });
    else if (wire === 1) fields.push({ number, wire: 1, varint: null, bytes: take(8) });
    else if (wire === 5) fields.push({ number, wire: 5, varint: null, bytes: take(4) });
    else throw new ProtobufError(`Unsupported wire type ${wire}.`);
  }
  return fields;
}

export function fieldBytes(field: ProtoField | undefined): Uint8Array {
  if (!field || field.wire !== 2 || !field.bytes) throw new ProtobufError("Expected a length-delimited field.");
  return field.bytes;
}

export function fieldNumber(field: ProtoField | undefined): bigint {
  if (!field) return 0n;
  if (field.wire !== 0 || field.varint === null) throw new ProtobufError("Expected a varint field.");
  return field.varint;
}
