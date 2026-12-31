import { onPagesRequest } from "../_lib/handler.js";

export async function onRequest(context) {
  return onPagesRequest(context);
}
