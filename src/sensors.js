export const SENSORS = {
  s2: {
    title: 'S-2 Cloud Explorer',
    wmtsLayer: 'dep_s2_geomad',
    resolutionM: 10,
    minYear: 2017,
    maxYear: 2025,
    defaultYear: 2025,
    defaultTileSize: 256,
  },
  ls: {
    title: 'Landsat Cloud Explorer',
    wmtsLayer: 'dep_ls_geomad',
    resolutionM: 30,
    minYear: 1999,
    maxYear: 2025,
    defaultYear: 2020,
    defaultTileSize: 128,
  },
};
