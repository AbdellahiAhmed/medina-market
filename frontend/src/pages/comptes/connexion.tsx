// Pages de connexion : /connexion (client) et /admin/connexion (vendeur). Email seulement.
// Données : POST /api/auth/connexion avec { email, espace }
// Backend : routes/comptes.py, requêtes dans requetes/comptes.py.

import { Loader2Icon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ErreurAlerte } from "@/components/commun";
import { Logo } from "@/components/mise-en-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Role } from "@/lib/api";
import { accueilDuRole, useConnexion, useUtilisateur } from "@/lib/auth";

const TEXTES = {
    client: { titre: "Se connecter", aide: "Entrez l'email de votre fiche client.", exemple: "prenom.nom@exemple.tn" },
    vendeur: { titre: "Espace vendeur", aide: "Entrez l'email de contact de votre boutique.", exemple: "contact@boutique.tn" },
};

// N'accepte qu'un chemin interne de l'espace demandé comme destination après connexion.
function retourSur(valeur: string | null, espace: Role) {
    if (!valeur || !valeur.startsWith("/") || valeur.startsWith("//")) return null;
    return valeur.startsWith("/admin") === (espace === "vendeur") ? valeur : null;
}

export function PageConnexion({ espace }: { espace: Role }) {
    const { utilisateur } = useUtilisateur();
    const connexion = useConnexion();
    const [params] = useSearchParams();
    const naviguer = useNavigate();
    const [email, setEmail] = useState("");
    const retour = retourSur(params.get("retour"), espace) ?? accueilDuRole(espace);
    const textes = TEXTES[espace];

    if (utilisateur?.role === espace && !connexion.isSuccess) return <Navigate to={retour} replace />;

    const envoyer = (e: FormEvent) => {
        e.preventDefault();
        connexion.mutate({ email: email.trim(), espace }, {
            onSuccess: ({ utilisateur: u }) => {
                toast.success(`Bienvenue, ${u.nom}`);
                naviguer(retour, { replace: true });
            },
        });
    };

    return (
        <main id="contenu" className="flex min-h-svh flex-col items-center justify-center bg-background px-6 py-12">
            <div className="w-full max-w-sm space-y-8">
                <div className="text-center"><Logo vers={accueilDuRole(espace)} clair={false} /></div>
                <div className="space-y-6 rounded-md border bg-card p-8">
                    <div className="space-y-1.5 text-center">
                        <h1 className="text-2xl">{textes.titre}</h1>
                        <p className="text-sm text-muted-foreground">{textes.aide}</p>
                    </div>
                    <form onSubmit={envoyer} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="email">Email</Label>
                            <Input id="email" type="email" autoComplete="email" required autoFocus value={email}
                                onChange={(e) => setEmail(e.target.value)} className="h-11" placeholder={textes.exemple} />
                        </div>
                        {connexion.isError && <ErreurAlerte erreur={connexion.error} titre="Connexion impossible" />}
                        <Button type="submit" size="lg" className="h-11 w-full" disabled={connexion.isPending}>
                            {connexion.isPending && <Loader2Icon className="animate-spin" data-icon="inline-start" />}
                            Se connecter
                        </Button>
                    </form>
                </div>
                {espace === "client" && (
                    <p className="text-center text-sm">
                        <Link to="/" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Continuer sans compte</Link>
                    </p>
                )}
            </div>
        </main>
    );
}
