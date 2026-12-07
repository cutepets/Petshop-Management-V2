import { isWebMcpEnabled, isWebMcpSupported } from './feature-detection';
import { registerDeclarativeTools } from './declarative-tools';
import { registerImperativeTools } from './imperative-tools';
import { declarativeToolDefinitions } from './schemas';

export function registerWebMcpTools(isAuthenticated: boolean) {
  if (!isAuthenticated || !isWebMcpEnabled() || !isWebMcpSupported()) return () => undefined;

  const cleanupDeclarative = registerDeclarativeTools(declarativeToolDefinitions);
  const cleanupImperative = registerImperativeTools();
  return () => {
    cleanupDeclarative();
    cleanupImperative();
  };
}
