const kokoro = Object.freeze({
  key: 'cedar-kokoro', model: 'hexgrad/Kokoro-82M',
  revision: 'f3ff3571791e39611d31c381e3a41a3af07b4987',
  enabled: 'COACH_PRIVATE_CPU_ENABLED', url: 'COACH_KOKORO_VOICE_URL'
});
const chatterbox = Object.freeze({
  key: 'cedar-chatterbox', model: 'ResembleAI/chatterbox-turbo',
  revision: '749d1c1a46eb10492095d68fbcf55691ccf137cd',
  enabled: 'COACH_PRIVATE_GPU_ENABLED', url: 'COACH_VOICE_URL'
});

export function voiceRoute(env = process.env) {
  if (env.COACH_NEURAL_VOICE_ENABLED !== '1') return null;
  const routes = { natural: kokoro, expressive: chatterbox };
  const route = env.COACH_NEURAL_VOICE_MODE
    ? Object.hasOwn(routes, env.COACH_NEURAL_VOICE_MODE) && routes[env.COACH_NEURAL_VOICE_MODE]
    : chatterbox;
  if (!route || env[route.enabled] !== '1' || !env[route.url]) return null;
  return { ...route, target: env[route.url] };
}
