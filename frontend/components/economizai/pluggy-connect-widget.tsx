'use client'

import dynamic from 'next/dynamic'

const PluggyConnect = dynamic(
  () => import('react-pluggy-connect').then((module) => module.PluggyConnect),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-muted-foreground">
        Carregando conexão segura…
      </p>
    ),
  },
)

const includeSandbox =
  process.env.NEXT_PUBLIC_PLUGGY_SANDBOX === undefined ||
  process.env.NEXT_PUBLIC_PLUGGY_SANDBOX === 'true'

export function PluggyConnectWidget({
  connectToken,
  onSuccess,
  onError,
  onClose,
}: {
  connectToken: string
  onSuccess: (itemId: string) => void | Promise<void>
  onError: (message: string) => void
  onClose: () => void
}) {
  return (
    <PluggyConnect
      connectToken={connectToken}
      includeSandbox={includeSandbox}
      language="pt"
      onSuccess={({ item }) => onSuccess(String(item.id))}
      onError={({ message }) => onError(message)}
      onLoadError={(error) => onError(error.message)}
      onClose={onClose}
    />
  )
}
