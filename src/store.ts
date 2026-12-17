import { create } from "zustand";
import { defaults, type Params } from "./schema";
import { registry } from "./generator";
export const useEditor = create(() => ({
  subtype: "house",
  params: defaults(registry.house.params),
}));
export function update(changes: Partial<Params>) {
  useEditor.setState((s) => ({ params: { ...s.params, ...changes } }));
}
