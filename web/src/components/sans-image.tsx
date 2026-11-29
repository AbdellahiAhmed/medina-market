import { ImageOffIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// La base ne contient pas de photos : on le dit au lieu d'inventer une image.
export function SansImage({ grand = false, className }: { grand?: boolean; className?: string }) {
    return (
        <div className={cn("flex flex-col items-center justify-center gap-1.5 bg-muted text-muted-foreground", className)}>
            <ImageOffIcon className={grand ? "size-10" : "size-6"} strokeWidth={1.5} aria-hidden />
            <span className={grand ? "text-sm" : "text-xs"}>Pas d'image</span>
        </div>
    );
}
