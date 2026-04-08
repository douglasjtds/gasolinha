"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { OfflineIndicator } from "@/components/offline-indicator";
import { clearCache } from "@/lib/offline-cache";
import { LogOut } from "lucide-react";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();

  const handleLogout = async () => {
    const supabase = createClient();
    clearCache("gasolinha:cache:");
    await supabase.auth.signOut();
    router.push("/login");
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur-md border-b border-border">
        <div className="max-w-5xl mx-auto px-4 md:px-8 flex items-center justify-between h-14">
          <Link
            href="/dashboard"
            className="flex items-center gap-2 font-medium tracking-tighter text-lg uppercase"
          >
            <Image
              src="/icons/icon-96x96.png"
              alt="Gasolinha"
              width={24}
              height={24}
              className="size-6"
            />
            <span>Gasolinha</span>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            className="text-muted-foreground hover:text-foreground"
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </header>

      <OfflineIndicator />

      <main className="max-w-5xl mx-auto px-4 md:px-8 py-6">
        {children}
      </main>
    </div>
  );
}
