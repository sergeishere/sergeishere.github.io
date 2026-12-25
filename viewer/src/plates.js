// Те же данные, что в файле Desk Friends.3mf. Модели готовят plates.py и bake.mjs в репозитории Printlook.
export const palette = ['#7A3CF0', '#FFFFFF', '#16C7B7', '#1B1D24', '#FF6A2B'];
export const plates = [
  { id: 'buddy', name: 'Buddy', time: '3h 51m', weight: '74 g', colors: [0, 1, 2, 3, 4] },
  { id: 'rocket', name: 'Rocket', time: '2h 38m', weight: '42 g', colors: [1, 4, 3, 2] },
  { id: 'vase', name: 'Vase', time: '3h 15m', weight: '58 g', colors: [2] },
  { id: 'gears', name: 'Gears', time: '1h 44m', weight: '33 g', colors: [4, 2, 0] },
];
export const backdrops = [
  ['sunflower', 'Sunflower', '#FFE681', '#F4AE1A'], ['studio', 'Studio', '#F7F8FA', '#CDD3DB'], ['sky', 'Sky', '#D9ECFD', '#8DBBE8'], ['mint', 'Mint', '#E2F5EC', '#97CCB9'], ['peach', 'Peach', '#FFE0C4', '#E79A95'],
  ['white', 'White', '#FFFFFF', '#F1F1F3'], ['graphite', 'Graphite', '#5A6575', '#2B323D'], ['black', 'Black', '#33343A', '#0C0C0E'], ['midnight', 'Midnight', '#2C3A63', '#0D1124'], ['scarlet', 'Scarlet', '#B3283A', '#5C0A1B'],
].map(([id, name, top, bottom]) => ({ id, name, top, bottom }));

const bytes = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
export const linear = hex => bytes(hex).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const isDark = b => { const t = linear(b.top), l = linear(b.bottom); return [0.2126, 0.7152, 0.0722].reduce((s, k, i) => s + k * (t[i] + l[i]) / 2, 0) < 0.25; };

/** Обратное к упаковке в bake.mjs: gzip, затем разности по плоскостям. */
export async function load(id) {
  const response = await fetch(new URL(`models/${id}.bin`, document.baseURI));
  if (!response.ok) throw new Error(`${id}: ${response.status}`);
  const data = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const size = new DataView(data.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + size)));
  let at = 4 + size;
  const { count, index } = head;
  const words = n => { const out = new Uint16Array(n); let p = 0; for (let i = 0; i < n; i++) out[i] = p = (p + data[at + i] + (data[at + n + i] << 8)) & 0xffff; at += 2 * n; return out; };
  const octets = n => { const out = new Uint8Array(n); let p = 0; for (let i = 0; i < n; i++) out[i] = p = (p + data[at + i]) & 255; at += n; return out; };
  const weave = (planes, Type) => { const out = new Type(count * 4); planes.forEach((plane, k) => { for (let i = 0; i < count; i++) out[i * 4 + k] = plane[i]; }); return out; };
  const position = weave([words(count), words(count), words(count)], Uint16Array);
  const normal = weave([octets(count), octets(count), octets(count)], Int8Array);
  const extra = weave([octets(count), octets(count)], Uint8Array);
  return { ...head, position, normal, extra, indices: words(index), shade: octets(head.ground * head.ground), side: head.ground };
}
