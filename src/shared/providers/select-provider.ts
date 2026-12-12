export function selectProvider<P extends string>(
  service: string,
  providerVariable: string,
  providers: readonly P[],
  requested: P | undefined,
  defaultProvider: P | undefined,
  configured: Readonly<Record<P, boolean>>,
): P {
  const selected = requested ?? defaultProvider;
  if (selected) {
    if (!providers.includes(selected) || !configured[selected]) {
      throw new Error(`${service} provider is not configured: ${selected}`);
    }
    return selected;
  }

  const available = providers.filter((provider) => configured[provider]);
  if (available.length === 0) {
    throw new Error(`no ${service} providers are configured`);
  }
  if (available.length === 1 && available[0]) {
    return available[0];
  }
  throw new Error(
    `multiple ${service} providers are configured; set ${providerVariable} or select one explicitly`,
  );
}
