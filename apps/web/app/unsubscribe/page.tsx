import UnsubscribeForm from './unsubscribe-form';

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ tenantId?: string; token?: string }>;
}) {
  const params = await searchParams;
  return <UnsubscribeForm tenantId={params.tenantId || ''} token={params.token || ''} />;
}
