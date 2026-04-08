import { WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center bg-background">
      <div className="rounded-full bg-muted p-4 mb-4">
        <WifiOff className="size-8 text-muted-foreground" />
      </div>
      <h1 className="text-xl font-semibold text-foreground mb-2">
        Você está offline
      </h1>
      <p className="text-sm text-muted-foreground max-w-xs">
        Verifique sua conexão e tente novamente.
      </p>
    </div>
  );
}
