import { createNet, type Net } from "./net";

let net: Promise<Net> | null = null;

/** Fetches the network once; after a failure the next call tries again. */
export const loadNet = () => {
  net ??= fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/merge-bot.bin`)
    .then((response) => {
      if (!response.ok) throw new Error(`The network could not be loaded: ${response.status}`);
      return response.arrayBuffer();
    })
    .then(createNet)
    .catch((error: unknown) => {
      net = null;
      throw error;
    });
  return net;
};
