import { LayoutDashboardIcon, LogOutIcon, MenuIcon, PackageIcon, ReceiptTextIcon, StoreIcon, UserIcon } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useDeconnexion, useUtilisateur } from "@/lib/auth";
import type { Utilisateur } from "@/lib/api";
import { cn } from "@/lib/utils";

const initiales = (nom: string) => nom.split(/\s+/).slice(0, 2).map((m) => m[0]?.toUpperCase()).join("");

function useSortir(apres = "/") {
    const deconnexion = useDeconnexion();
    const naviguer = useNavigate();
    return {
        enCours: deconnexion.isPending,
        sortir: () => deconnexion.mutate(undefined, { onSuccess: () => { toast.success("Vous êtes déconnecté"); naviguer(apres); } }),
    };
}

export function Logo({ vers = "/", clair = true }: { vers?: string; clair?: boolean }) {
    return (
        <Link to={vers} className={cn("rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring",
            clair ? "text-primary-foreground" : "text-primary")}>
            <span className="font-heading text-xl leading-none">Médina Market</span>
        </Link>
    );
}

function LienSaut() {
    return (
        <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">
            Aller au contenu
        </a>
    );
}

function MenuClient({ utilisateur }: { utilisateur: Utilisateur }) {
    const { sortir, enCours } = useSortir();
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-10 gap-2 px-2 text-primary-foreground hover:bg-white/10 hover:text-primary-foreground aria-expanded:bg-white/10 aria-expanded:text-primary-foreground">
                    <Avatar className="size-7"><AvatarFallback className="bg-white text-xs font-semibold text-black">{initiales(utilisateur.nom)}</AvatarFallback></Avatar>
                    <span className="hidden max-w-40 truncate sm:inline">{utilisateur.nom}</span>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="font-normal">
                    <p className="font-medium text-foreground">{utilisateur.nom}</p>
                    <p className="text-xs text-muted-foreground">Client {utilisateur.client_id}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild><Link to="/compte/commandes"><PackageIcon /> Mes commandes</Link></DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={sortir} disabled={enCours}><LogOutIcon /> Se déconnecter</DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

// Site public et espace client.
export function MiseEnPage() {
    const { utilisateur, chargement } = useUtilisateur();
    const lien = ({ isActive }: { isActive: boolean }) =>
        cn("px-1 py-1 text-sm underline-offset-[6px] decoration-2 decoration-white",
            isActive ? "text-primary-foreground underline" : "text-primary-foreground/75 hover:text-primary-foreground");

    return (
        <div className="flex min-h-svh flex-col">
            <LienSaut />
            <header className="bg-primary">
                <div className="mx-auto flex h-16 max-w-7xl items-center gap-8 px-4 sm:px-6 lg:px-8">
                    <Logo />
                    <nav className="hidden items-center gap-6 sm:flex" aria-label="Navigation principale">
                        <NavLink to="/" end className={lien}>Catalogue</NavLink>
                        {utilisateur?.role === "client" && <NavLink to="/compte/commandes" className={lien}>Mes commandes</NavLink>}
                    </nav>
                    <div className="ml-auto flex items-center gap-2">
                        {chargement ? null : utilisateur?.role === "client" ? <MenuClient utilisateur={utilisateur} /> : (
                                <Button asChild className="h-9 bg-white text-black hover:bg-white/90">
                                    <Link to="/connexion"><UserIcon data-icon="inline-start" /> Se connecter</Link>
                                </Button>
                            )}
                    </div>
                </div>
            </header>

            <main id="contenu" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
                <Outlet />
            </main>

            <footer className="bg-primary text-primary-foreground/75">
                <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-4 py-6 text-sm sm:px-6 lg:px-8">
                    <span>Médina Market, place de marché des artisans et boutiques de Tunisie</span>
                    <span>Projet MongoDB, base « medina »</span>
                </div>
            </footer>
        </div>
    );
}

const LIENS_VENDEUR = [
    { vers: "/admin", texte: "Tableau de bord", icone: LayoutDashboardIcon, fin: true },
    { vers: "/admin/produits", texte: "Mes produits", icone: PackageIcon },
    { vers: "/admin/commandes", texte: "Commandes reçues", icone: ReceiptTextIcon },
];

function NavVendeur({ utilisateur, surFermeture }: { utilisateur: Utilisateur; surFermeture?: () => void }) {
    const { sortir, enCours } = useSortir("/admin/connexion");
    return (
        <div className="flex h-full flex-col gap-6 p-4">
            <div className="flex items-center gap-3 rounded-md bg-white/8 p-3">
                <Avatar className="size-9"><AvatarFallback className="bg-white text-sm font-semibold text-black">{initiales(utilisateur.nom)}</AvatarFallback></Avatar>
                <div className="min-w-0">
                    <p className="truncate font-medium">{utilisateur.nom}</p>
                    <p className="text-xs text-primary-foreground/65">Vendeur {utilisateur.vendeur_id}</p>
                </div>
            </div>
            <nav className="flex flex-col gap-1" aria-label="Espace vendeur">
                {LIENS_VENDEUR.map(({ vers, texte, icone: Icone, fin }) => (
                    <NavLink key={vers} to={vers} end={fin} onClick={surFermeture}
                        className={({ isActive }) => cn("flex items-center gap-3 rounded-md border-l-[3px] px-3 py-2.5 text-sm transition-colors",
                            isActive ? "border-white bg-white/10 font-medium text-primary-foreground" : "border-transparent text-primary-foreground/75 hover:bg-white/5 hover:text-primary-foreground")}>
                        <Icone className="size-4" aria-hidden /> {texte}
                    </NavLink>
                ))}
            </nav>
            <div className="mt-auto flex flex-col gap-1 border-t border-white/10 pt-4 text-sm">
                <Link to="/" className="flex items-center gap-3 rounded-md px-3 py-2 text-primary-foreground/75 hover:bg-white/5 hover:text-primary-foreground">
                    <StoreIcon className="size-4" aria-hidden /> Voir le catalogue public
                </Link>
                <button type="button" onClick={sortir} disabled={enCours}
                    className="flex items-center gap-3 rounded-md px-3 py-2 text-left text-primary-foreground/75 hover:bg-white/5 hover:text-primary-foreground">
                    <LogOutIcon className="size-4" aria-hidden /> Se déconnecter
                </button>
            </div>
        </div>
    );
}

// Espace vendeur : back-office avec barre latérale.
export function MiseEnPageVendeur() {
    const { utilisateur } = useUtilisateur();
    const [menuOuvert, setMenuOuvert] = useState(false);
    if (!utilisateur) return null;
    return (
        <div className="min-h-svh lg:grid lg:grid-cols-[16rem_1fr]">
            <LienSaut />
            <aside className="sticky top-0 hidden h-svh flex-col bg-primary text-primary-foreground lg:flex">
                <div className="flex h-16 items-center px-5"><Logo vers="/admin" /></div>
                <NavVendeur utilisateur={utilisateur} />
            </aside>

            <header className="bg-primary lg:hidden">
                <div className="flex h-14 items-center gap-3 px-4">
                    <Sheet open={menuOuvert} onOpenChange={setMenuOuvert}>
                        <SheetTrigger asChild>
                            <Button variant="ghost" size="icon" className="text-primary-foreground hover:bg-white/10 hover:text-primary-foreground" aria-label="Ouvrir le menu">
                                <MenuIcon />
                            </Button>
                        </SheetTrigger>
                        <SheetContent side="left" className="w-72 border-0 bg-primary p-0 text-primary-foreground">
                            <SheetHeader className="sr-only"><SheetTitle>Espace vendeur</SheetTitle></SheetHeader>
                            <div className="flex h-16 items-center px-5"><Logo vers="/admin" /></div>
                            <NavVendeur utilisateur={utilisateur} surFermeture={() => setMenuOuvert(false)} />
                        </SheetContent>
                    </Sheet>
                    <Logo vers="/admin" />
                </div>
            </header>

            <main id="contenu" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
                <Outlet />
            </main>
        </div>
    );
}
