import "react";

declare module "react" {
  // oxlint-disable-next-line typescript/consistent-type-definitions -- augments the React type
  interface CSSProperties {
    [key: `--${string}`]: string | number | undefined;
  }
}
