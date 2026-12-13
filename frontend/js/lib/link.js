// The diabetes -> eye link from backend/fusion.py, for the live example on the
// home page. A test keeps the two in step.
const BETA = 0.8, FIRES_ABOVE = 0.5;

export function linkedEye(eye, diabetes) {
  if (diabetes <= FIRES_ABOVE) return eye;
  const q = Math.min(Math.max(eye, 0.001), 0.999);
  const raised = 1 / (1 + Math.exp(-(Math.log(q / (1 - q)) + BETA * (diabetes - 0.5) * 2)));
  return Math.max(eye, raised);
}
