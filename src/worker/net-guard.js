/**
 * Refuses requests from the detection worker to other sites.
 *
 * The page's Content-Security-Policy does not apply to a worker, and MediaPipe sends usage
 * metrics to Google from inside one, a minute after its first use. This replaces the
 * worker's fetch, so it has to be imported before anything that might use it.
 */

const nativeFetch = self.fetch.bind(self);

self.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, self.location.href);
  if (/^https?:$/.test(url.protocol) && url.origin !== self.location.origin) {
    return Promise.reject(new TypeError(`shushot does not allow requests to ${url.origin}`));
  }
  return nativeFetch(input, init);
};
