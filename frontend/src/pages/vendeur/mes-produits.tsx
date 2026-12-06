// Espace vendeur, /admin/produits : la liste de ses produits et la modification du stock.
// Données : GET /api/vendeur/produits?q=... (recherche par nom, R8) et PATCH /api/vendeur/produits/<id>/stock
// Backend : routes/vendeur.py, requêtes dans requetes/vendeur.py (produits_du_vendeur, modifier_stock).

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2Icon, PencilIcon, SearchIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { EtatStock, ErreurAlerte, Pagination, Prix, TitrePage, Vide } from "@/components/commun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, versParams, type Page, type ProduitResume } from "@/lib/api";
import { cn } from "@/lib/utils";

export function PageMesProduits() {
    const [page, setPage] = useState(1);
    const [recherche, setRecherche] = useState("");
    const [q, setQ] = useState("");
    const [edition, setEdition] = useState<ProduitResume | null>(null);
    const produits = useQuery({
        queryKey: ["vendeur", "produits", q, page],
        queryFn: () => api<Page<ProduitResume>>(`/vendeur/produits?${versParams({ q, page, limite: 20 })}`),
        placeholderData: keepPreviousData,
    });

    return (
        <div>
            <TitrePage titre="Mes produits" description="Les produits épuisés ou presque apparaissent en premier. Modifiez le stock après un réassort." />
            <form className="mb-4 flex max-w-md gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setQ(recherche.trim()); setPage(1); }}>
                <div className="relative flex-1">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                    <Input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un produit par son nom"
                        aria-label="Chercher un de vos produits" className="h-10 bg-card pl-9" />
                </div>
                <Button type="submit" variant="outline" size="lg" className="h-10">Chercher</Button>
            </form>

            {produits.isPending ? <Skeleton className="h-96" /> : produits.isError ? <ErreurAlerte erreur={produits.error} /> : produits.data.total === 0 ? (
                <Vide>{q ? `Aucun de vos produits ne correspond à « ${q} ».` : "Votre catalogue est vide."}</Vide>
            ) : (
                <>
                    <Card className="py-0">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="pl-4">Produit</TableHead>
                                    <TableHead className="hidden md:table-cell">Catégorie</TableHead>
                                    <TableHead className="text-right">Prix</TableHead>
                                    <TableHead className="text-right">Stock</TableHead>
                                    <TableHead className="hidden sm:table-cell">État</TableHead>
                                    <TableHead className="w-28 pr-4"><span className="sr-only">Action</span></TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody className={cn(produits.isPlaceholderData && "opacity-60")}>
                                {produits.data.produits?.map((p) => (
                                    <TableRow key={p._id}>
                                        <TableCell className="max-w-72 pl-4 whitespace-normal">
                                            <Link to={`/produits/${p._id}`} className="font-medium hover:text-primary hover:underline">{p.nom}</Link>
                                            <p className="text-xs text-muted-foreground">Réf. {p.sku}{p.actif === false && ", retiré de la vente"}</p>
                                        </TableCell>
                                        <TableCell className="hidden text-muted-foreground md:table-cell">{p.categorie}</TableCell>
                                        <TableCell className="text-right"><Prix produit={p} /></TableCell>
                                        <TableCell className="text-right font-semibold tabular-nums">
                                            {p.stock}
                                            {p.variantes && p.variantes.length > 0 && <p className="text-xs font-normal text-muted-foreground">{p.variantes.length} tailles</p>}
                                        </TableCell>
                                        <TableCell className="hidden sm:table-cell"><EtatStock stock={p.stock} /></TableCell>
                                        <TableCell className="pr-4 text-right">
                                            <Button variant="outline" onClick={() => setEdition(p)} aria-label={`Modifier le stock de ${p.nom}`}>
                                                <PencilIcon data-icon="inline-start" /> Stock
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </Card>
                    <Pagination page={produits.data.page} pages={produits.data.pages} onPage={setPage} />
                </>
            )}
            {edition && <DialogStock produit={edition} onClose={() => setEdition(null)} />}
        </div>
    );
}

function DialogStock({ produit, onClose }: { produit: ProduitResume; onClose: () => void }) {
    const client = useQueryClient();
    const tailles = produit.variantes ?? [];
    const [valeurs, setValeurs] = useState<Record<string, string>>(
        tailles.length ? Object.fromEntries(tailles.map((v) => [v.taille, String(v.stock)])) : { "": String(produit.stock) },
    );

    const enregistrer = useMutation({
        mutationFn: async () => {
            // Une requête par taille modifiée ; le serveur recalcule le stock total à chaque fois.
            const modifs = Object.entries(valeurs).filter(([taille, v]) =>
                Number(v) !== (taille ? tailles.find((t) => t.taille === taille)?.stock : produit.stock));
            let resultat: ProduitResume | undefined;
            for (const [taille, v] of modifs) {
                resultat = await api<ProduitResume>(`/vendeur/produits/${produit._id}/stock`, {
                    methode: "PATCH", corps: { stock: Number(v), ...(taille && { taille }) },
                });
            }
            return resultat;
        },
        onSuccess: (resultat) => {
            client.invalidateQueries({ queryKey: ["vendeur"] });
            client.invalidateQueries({ queryKey: ["produit", produit._id] });
            toast.success(resultat ? `Stock mis à jour : ${resultat.stock} pièces` : "Aucune modification", { description: produit.nom });
            onClose();
        },
    });

    const envoyer = (e: FormEvent) => {
        e.preventDefault();
        enregistrer.mutate();
    };

    return (
        <Dialog open onOpenChange={(ouvert) => !ouvert && onClose()}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={envoyer} className="space-y-5">
                    <DialogHeader>
                        <DialogTitle>Modifier le stock</DialogTitle>
                        <DialogDescription>{produit.nom}</DialogDescription>
                    </DialogHeader>
                    <div className={cn("grid gap-3", tailles.length > 1 && "grid-cols-3")}>
                        {Object.entries(valeurs).map(([taille, v]) => (
                            <div key={taille} className="space-y-1.5">
                                <Label htmlFor={`stock-${taille || "total"}`}>{taille ? `Taille ${taille}` : "Pièces en stock"}</Label>
                                <Input id={`stock-${taille || "total"}`} type="number" min={0} max={100000} step={1} required value={v}
                                    onChange={(e) => setValeurs({ ...valeurs, [taille]: e.target.value })} className="h-10 tabular-nums" />
                            </div>
                        ))}
                    </div>
                    {tailles.length > 0 && (
                        <p className="text-sm text-muted-foreground">
                            Stock total après enregistrement : <span className="font-semibold text-foreground tabular-nums">{Object.values(valeurs).reduce((s, v) => s + (Number(v) || 0), 0)}</span>
                        </p>
                    )}
                    {enregistrer.isError && <ErreurAlerte erreur={enregistrer.error} titre="Stock non enregistré" />}
                    <DialogFooter>
                        <Button type="button" variant="outline" size="lg" onClick={onClose}>Annuler</Button>
                        <Button type="submit" size="lg" disabled={enregistrer.isPending}>
                            {enregistrer.isPending && <Loader2Icon className="animate-spin" data-icon="inline-start" />}
                            Enregistrer
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
