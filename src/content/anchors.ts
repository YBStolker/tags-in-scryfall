export function findPrints(root: ParentNode = document): HTMLElement | null {
  return root.querySelector<HTMLElement>("div.prints");
}
