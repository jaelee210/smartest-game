"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";

export default function JoinPage() {
  const params = useParams();
  const router = useRouter();
  const code = params.code as string;

  useEffect(() => {
    // Redirect to lobby — joining is now handled there
    router.replace(`/lobby/${code}`);
  }, [code, router]);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-4xl">🧠</div>
    </div>
  );
}
