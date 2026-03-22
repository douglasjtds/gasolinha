"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";

export default function DashboardPage() {
  const router = useRouter();

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
  };

  return (
    <div className="min-h-screen bg-zinc-50">
      <main className="mx-auto max-w-md min-h-screen bg-white shadow-sm flex flex-col">
        <header className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 bg-white sticky top-0 z-10">
          <div className="font-medium tracking-tighter text-lg text-zinc-900 uppercase">
            Gasolinha
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            className="text-zinc-500 hover:text-zinc-900"
          >
            <LogOut className="size-4" />
          </Button>
        </header>

        <div className="flex-1 flex items-center justify-center p-5">
          <div className="text-center">
            <h1 className="text-lg font-medium text-zinc-900 mb-2">
              Dashboard
            </h1>
            <p className="text-sm text-zinc-500">
              Em breve: seus veículos e abastecimentos.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
