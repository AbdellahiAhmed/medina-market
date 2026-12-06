// Espace vendeur, /admin : tableau de bord.
// Données : GET /api/vendeur/tableau-de-bord?annee=2025
// Backend : routes/vendeur.py, requêtes dans requetes/vendeur.py (A2, A3, A4).

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangleIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ErreurAlerte, TitrePage, Vide } from "@/components/commun";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, decimal, dt, dtArrondi, entier, MOIS, type TableauDeBord } from "@/lib/api";
import { cn } from "@/lib/utils";

const configGraphique = { chiffreAffaires: { label: "Chiffre d'affaires", color: "var(--chart-1)" } } satisfies ChartConfig;

export function PageTableauDeBord() {
    const [params, setParams] = useSearchParams();
    const annee = params.get("annee") ?? "2025";
    const donnees = useQuery({
        queryKey: ["vendeur", "tableau", annee],
        queryFn: () => api<TableauDeBord>(`/vendeur/tableau-de-bord?annee=${annee}`),
        placeholderData: keepPreviousData,
    });

    const selecteur = (
        <div className="w-36 space-y-1.5">
            <Label htmlFor="annee">Année</Label>
            <Select value={annee} onValueChange={(v) => setParams({ annee: v })}>
                <SelectTrigger id="annee" className="h-10 w-full bg-card"><SelectValue /></SelectTrigger>
                <SelectContent>{["2024", "2025", "2026"].map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
            </Select>
        </div>
    );

    if (donnees.isPending) return <div className="space-y-6"><Skeleton className="h-16 w-1/2" /><Skeleton className="h-28" /><Skeleton className="h-80" /></div>;
    if (donnees.isError) return <ErreurAlerte erreur={donnees.error} />;

    const d = donnees.data;
    const i = d.indicateurs;
    const graphique = d.chiffreAffairesMensuel.map((m) => ({ ...m, libelle: MOIS[m.mois - 1] }));

    return (
        <div className={cn("space-y-8 transition-opacity", donnees.isPlaceholderData && "opacity-60")}>
            <TitrePage titre={d.vendeur.nom_boutique}
                description={`Vos ventes livrées en ${d.annee}${d.vendeur.adresse?.ville ? `, boutique de ${d.vendeur.adresse.ville}` : ""}. Commission de la plateforme : ${Math.round(d.vendeur.taux_commission * 100)} %.`}
                action={selecteur} />

            {(d.catalogue.ruptures > 0 || d.catalogue.stockFaible > 0) && (
                <Alert>
                    <AlertTriangleIcon />
                    <AlertTitle>Stock à surveiller</AlertTitle>
                    <AlertDescription>
                        {d.catalogue.ruptures} produit{d.catalogue.ruptures > 1 ? "s" : ""} épuisé{d.catalogue.ruptures > 1 ? "s" : ""} et {d.catalogue.stockFaible} avec moins de 5 pièces.
                        <Link to="/admin/produits" className="ml-1 font-medium underline underline-offset-4">Mettre à jour le stock</Link>
                    </AlertDescription>
                </Alert>
            )}

            <dl className="grid grid-cols-2 rounded-md border border-t-4 border-t-primary bg-card px-4 lg:grid-cols-5">
                {[
                    ["Ventes livrées", dtArrondi(i.chiffreAffaires), `${entier(i.commandesLivrees)} commandes`],
                    ["Commission plateforme", dtArrondi(i.commission), `${Math.round(d.vendeur.taux_commission * 100)} % des ventes`],
                    ["Panier moyen", dtArrondi(i.panierMoyen), "par commande livrée"],
                    ["Note moyenne", i.noteMoyenne ? `${decimal(i.noteMoyenne, 2)} / 5` : "Aucune", `${entier(i.nombreAvis)} avis`],
                    ["Catalogue", `${d.catalogue.actifs} actifs`, `sur ${d.catalogue.produits} produits`],
                ].map(([titre, valeur, detail], n) => (
                    <div key={titre} className={cn("py-4 pr-4", n > 0 && "lg:border-l lg:pl-5", n % 2 === 1 && "border-l pl-4 lg:pl-5")}>
                        <dt className="text-sm text-muted-foreground">{titre}</dt>
                        <dd className="font-heading text-2xl tabular-nums sm:text-3xl">{valeur}</dd>
                        <dd className="text-xs text-muted-foreground">{detail}</dd>
                    </div>
                ))}
            </dl>

            <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <Card>
                    <CardHeader>
                        <CardTitle>Chiffre d'affaires par mois</CardTitle>
                        <CardDescription>Montant de vos lignes dans les commandes livrées, en dinars</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {i.commandesLivrees === 0 ? <Vide>Aucune commande livrée en {d.annee}.</Vide> : (
                            <ChartContainer config={configGraphique} className="aspect-auto h-72 w-full">
                                <BarChart data={graphique} margin={{ left: 4, right: 4 }}>
                                    <CartesianGrid vertical={false} />
                                    <XAxis dataKey="libelle" tickLine={false} axisLine={false} tickMargin={8} />
                                    <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => entier(v)} />
                                    <ChartTooltip cursor={false} content={<ChartTooltipContent formatter={(v, _n, item) => (
                                        <div className="flex w-full justify-between gap-4">
                                            <span className="text-muted-foreground">{item.payload.commandes} commandes</span>
                                            <span className="font-medium tabular-nums">{dt(Number(v))}</span>
                                        </div>
                                    )} />} />
                                    <Bar dataKey="chiffreAffaires" fill="var(--color-chiffreAffaires)" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ChartContainer>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Note par catégorie</CardTitle>
                        <CardDescription>Moyenne pondérée par le nombre d'avis</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {d.notesParCategorie.length === 0 ? <p className="text-muted-foreground">Aucun avis pour l'instant.</p> : d.notesParCategorie.map((n) => (
                            <div key={n.categorie} className="space-y-1.5">
                                <div className="flex justify-between text-sm">
                                    <span>{n.categorie}</span>
                                    <span><span className="font-semibold tabular-nums">{decimal(n.note, 2)}</span><span className="text-muted-foreground"> sur {n.avis} avis</span></span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-secondary" aria-hidden>
                                    <div className="h-full rounded-full bg-primary" style={{ width: `${(n.note / 5) * 100}%` }} />
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>Meilleures ventes {d.annee}</CardTitle>
                    <CardDescription>En pièces vendues, hors commandes annulées ou retournées</CardDescription>
                </CardHeader>
                <CardContent>
                    {d.meilleuresVentes.length === 0 ? <p className="text-muted-foreground">Aucune vente sur la période.</p> : (
                        <Table>
                            <TableHeader>
                                <TableRow><TableHead className="w-12">Rang</TableHead><TableHead>Produit</TableHead><TableHead className="hidden sm:table-cell">Catégorie</TableHead><TableHead className="text-right">Pièces</TableHead><TableHead className="text-right">Ventes</TableHead></TableRow>
                            </TableHeader>
                            <TableBody>
                                {d.meilleuresVentes.map((v, n) => (
                                    <TableRow key={v._id}>
                                        <TableCell className="text-muted-foreground tabular-nums">{n + 1}</TableCell>
                                        <TableCell><Link to={`/produits/${v._id}`} className="font-medium hover:text-primary hover:underline">{v.nom}</Link></TableCell>
                                        <TableCell className="hidden text-muted-foreground sm:table-cell">{v.categorie}</TableCell>
                                        <TableCell className="text-right tabular-nums">{v.quantite}</TableCell>
                                        <TableCell className="text-right tabular-nums">{dtArrondi(v.chiffreAffaires)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
