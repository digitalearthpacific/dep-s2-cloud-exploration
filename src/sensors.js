export const SENSORS = {
  s2: {
    title: 'S-2 Cloud Explorer',
    wmtsLayer: 'dep_s2_geomad',
    resolutionM: 10,
    minYear: 2017,
    maxYear: 2025,
    defaultYear: 2025,
    defaultTileSize: 256,
    rgbRange: { min: 0, max: 3000 },
    qaLabel: 'SCL',
  },
  ls: {
    title: 'Landsat Cloud Explorer',
    wmtsLayer: 'dep_ls_geomad',
    resolutionM: 30,
    minYear: 1999,
    maxYear: 2025,
    defaultYear: 2020,
    defaultTileSize: 128,
    rgbRange: { min: 7273, max: 18182 }, // Collection 2 L2: 0.0 to 0.3 reflectance
    qaLabel: 'QA_PIXEL',
  },
};
