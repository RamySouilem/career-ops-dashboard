// The map's projection: Equal Earth (Šavrič, Patterson, Jenny 2018), fitted to a 1000-wide drawing
const equalEarth = ([lon, lat]) => {
  const t = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat * Math.PI / 180)), t2 = t * t, t6 = t2 ** 3;
  return [2 * Math.sqrt(3) * lon * Math.PI / 180 * Math.cos(t) / (3 * (9 * 0.003796 * t6 * t2 + 7 * 0.000893 * t6 + 3 * -0.081106 * t2 + 1.340264)),
    -t * (0.003796 * t6 * t2 + 0.000893 * t6 - 0.081106 * t2 + 1.340264)];
};
const K = 500 / equalEarth([180, 0])[0], TOP = equalEarth([0, 84])[1] * K;
/** [longitude, latitude] → [x, y] on the map */
export const project = (p) => { const [x, y] = equalEarth(p); return [x * K + 500, y * K - TOP]; };
