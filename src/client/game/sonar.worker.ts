import { createSonarHandler, type SonarRequest } from './sonarWorkerProtocol';

const handle = createSonarHandler();
self.onmessage = (event: MessageEvent<SonarRequest>) => {
  const reply = handle(event.data);
  if (reply) self.postMessage(reply);
};
