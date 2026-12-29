import Link from "next/link";
import { Button } from "@/components/ui/button";
import { GraduationCap } from "lucide-react";

export default function StudentNotFound() {
  return (
    <div data-testid="studentNotFoundPage" className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary/10 via-primary/5 to-transparent">
      <div className="text-center px-4">
        <div className="mx-auto w-16 h-16 bg-muted rounded-full flex items-center justify-center mb-6">
          <GraduationCap className="h-8 w-8 text-muted-foreground" />
        </div>
        <h1 data-testid="error_title" className="text-2xl font-bold mb-2 text-foreground">Estudiante no encontrado</h1>
        <p data-testid="error_description" className="text-muted-foreground mb-6">
          El perfil que buscas no existe o no está disponible.
        </p>
        <Link href="/dashboard" data-testid="back_to_dashboard_link">
          <Button data-testid="back_to_dashboard_button">Volver al Dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
