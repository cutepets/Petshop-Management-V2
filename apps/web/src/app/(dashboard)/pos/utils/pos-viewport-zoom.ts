function formatZoomNumber(value: number) {
  return Number(value.toFixed(6)).toString();
}

function formatInversePercent(scale: number) {
  return `${formatZoomNumber(100 / scale)}%`;
}

export function getPosViewportZoomStyle(zoomLevel: number) {
  const clampedZoomLevel = Math.max(75, Math.min(150, zoomLevel));
  const scale = clampedZoomLevel / 100;
  const inverseSize = formatInversePercent(scale);

  return {
    transform: `scale(${formatZoomNumber(scale)})`,
    transformOrigin: 'top left',
    width: inverseSize,
    height: `${formatZoomNumber(100 / scale)}vh`,
  };
}
