"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useDebounce } from "use-debounce";
import {
  formatSkillLabel,
  MAX_RATE_PARAM,
  normalizeSkillOptions,
  parseMaxHourlyRate,
  serializeMaxHourlyRate,
} from "@/features/mentor-discovery";

function committedMaxRate(raw: string | null): string {
  const parsed = parseMaxHourlyRate(raw);
  return parsed.status === "valid" ? serializeMaxHourlyRate(parsed.value) : "";
}

interface MentorFiltersProps {
  allSkills: string[];
}

const MAX_KEYWORD_LENGTH = 100;
const DEBOUNCE_MS = 300;
const MAX_RATE_INPUT_LENGTH = 12;

export function MentorFilters({ allSkills }: MentorFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialKeyword = searchParams.get("keyword") || "";
  const initialSkillsKey = searchParams.getAll("skill").join("\u0000");

  const initialMaxRate = searchParams.get(MAX_RATE_PARAM) || "";

  const [keyword, setKeyword] = useState(initialKeyword);
  const [maxRateInput, setMaxRateInput] = useState(initialMaxRate);
  const [selectedSkills, setSelectedSkills] = useState<string[]>(
    initialSkillsKey ? initialSkillsKey.split("\u0000") : []
  );
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draftSkills, setDraftSkills] = useState<string[]>(selectedSkills);
  const isFirstRender = useRef(true);
  const lastUrlRef = useRef(searchParams.toString());

  const [debouncedKeyword] = useDebounce(keyword, DEBOUNCE_MS);
  const [debouncedMaxRate] = useDebounce(maxRateInput, DEBOUNCE_MS);
  const maxRateParse = parseMaxHourlyRate(maxRateInput);
  const skillOptions = useMemo(() => normalizeSkillOptions(allSkills), [allSkills]);

  useEffect(() => {
    setKeyword(initialKeyword);
  }, [initialKeyword]);

  useEffect(() => {
    setMaxRateInput((prev) => {
      const typed = parseMaxHourlyRate(prev);
      const fromUrl = parseMaxHourlyRate(initialMaxRate);
      if (typed.status === "invalid" && fromUrl.status === "none") return prev;
      if (
        typed.status === "valid" &&
        fromUrl.status === "valid" &&
        typed.value === fromUrl.value
      ) {
        return prev;
      }
      return initialMaxRate;
    });
  }, [initialMaxRate]);

  useEffect(() => {
    const nextSkills = initialSkillsKey ? initialSkillsKey.split("\u0000") : [];
    setSelectedSkills(nextSkills);
    setDraftSkills(nextSkills);
  }, [initialSkillsKey]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    // A run caused by the URL or by a pending debounce holds stale input and would undo an external clear.
    const urlKey = searchParams.toString();
    if (lastUrlRef.current !== urlKey) {
      lastUrlRef.current = urlKey;
      return;
    }
    if (debouncedKeyword !== keyword || debouncedMaxRate !== maxRateInput) {
      return;
    }

    const nextParams = new URLSearchParams();
    const trimmedKeyword = debouncedKeyword.trim();
    if (trimmedKeyword) {
      nextParams.set("keyword", trimmedKeyword);
    }
    selectedSkills.forEach((skill) => nextParams.append("skill", skill));
    const nextMaxRate = committedMaxRate(debouncedMaxRate);
    if (nextMaxRate) {
      nextParams.set(MAX_RATE_PARAM, nextMaxRate);
    }

    const currentComparable = new URLSearchParams();
    const currentKeyword = (searchParams.get("keyword") || "").trim();
    if (currentKeyword) {
      currentComparable.set("keyword", currentKeyword);
    }
    searchParams.getAll("skill").forEach((skill) => currentComparable.append("skill", skill));
    const currentMaxRate = committedMaxRate(searchParams.get(MAX_RATE_PARAM));
    if (currentMaxRate) {
      currentComparable.set(MAX_RATE_PARAM, currentMaxRate);
    }

    if (nextParams.toString() === currentComparable.toString()) {
      return;
    }

    const queryString = nextParams.toString();
    router.replace(queryString ? `${pathname}?${queryString}` : pathname);
  }, [keyword, maxRateInput, debouncedKeyword, debouncedMaxRate, selectedSkills, pathname, router, searchParams]);

  const toggleSkill = (skill: string) => {
    setSelectedSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const toggleDraftSkill = (skill: string) => {
    setDraftSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const clearFilters = () => {
    setKeyword("");
    setMaxRateInput("");
    setSelectedSkills([]);
    setDraftSkills([]);
  };

  const clearKeyword = () => {
    setKeyword("");
  };

  const handleDialogOpenChange = (open: boolean) => {
    if (open) {
      setDraftSkills(selectedSkills);
    }
    setDialogOpen(open);
  };

  const applyMobileFilters = () => {
    setSelectedSkills(draftSkills);
    setDialogOpen(false);
  };

  const hasActiveFilters = Boolean(
    keyword.trim() || maxRateInput.trim() || selectedSkills.length > 0
  );

  return (
    <div data-testid="mentorFilters" className="lg:sticky lg:top-20 space-y-4 lg:space-y-6">
      <div className="flex items-end gap-2 lg:block">
        <div className="flex-1 min-w-0">
          <label
            htmlFor="mentor-keyword-search"
            data-testid="search_label"
            className="text-sm font-medium mb-1.5 hidden lg:block"
          >
            Buscar mentor
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="mentor-keyword-search"
              data-testid="keyword_search_input"
              aria-label="Buscar mentor"
              placeholder="Buscar mentor..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              maxLength={MAX_KEYWORD_LENGTH}
              className="pl-9 pr-9"
            />
            {keyword && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="clear_keyword_button"
                onClick={clearKeyword}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-sm text-muted-foreground transition-none hover:bg-transparent hover:text-foreground ring-offset-0"
                aria-label="Limpiar búsqueda"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="lg:hidden shrink-0">
          <Dialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                data-testid="filters_dialog_button"
                className="px-3.5"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>
                  Filtros{selectedSkills.length > 0 ? ` (${selectedSkills.length})` : ""}
                </span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md max-h-[85vh] flex flex-col">
              <DialogHeader>
                <DialogTitle>Filtrar por especialidad</DialogTitle>
                <DialogDescription>
                  Selecciona una o más especialidades para acotar el directorio.
                </DialogDescription>
              </DialogHeader>
              <div className="flex-1 overflow-y-auto py-2">
                <div className="flex flex-wrap gap-2">
                  {skillOptions.map((option) => {
                    const isSelected = draftSkills.includes(option.value);
                    return (
                      <Button
                        key={option.value}
                        type="button"
                        variant="ghost"
                        data-testid="skill_badge"
                        aria-pressed={isSelected}
                        onClick={() => toggleDraftSkill(option.value)}
                        className="inline-block h-auto min-h-0 whitespace-normal rounded-md p-0 font-normal text-base transition-none hover:bg-transparent hover:text-inherit"
                      >
                        <Badge
                          variant={isSelected ? "default" : "outline"}
                          className="cursor-pointer px-3 py-1.5 text-xs"
                        >
                          {option.label}
                        </Badge>
                      </Button>
                    );
                  })}
                </div>
              </div>
              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  data-testid="clear_filters_button"
                  onClick={() => setDraftSkills([])}
                  disabled={draftSkills.length === 0}
                >
                  Limpiar filtros
                </Button>
                <Button
                  type="button"
                  data-testid="apply_filters_button"
                  onClick={applyMobileFilters}
                >
                  Aplicar filtros
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div data-testid="max_rate_filter">
        <label
          htmlFor="mentor-max-rate"
          data-testid="max_rate_label"
          className="text-sm font-medium mb-1.5 block"
        >
          Tarifa máxima por hora (USD)
        </label>
        <Input
          id="mentor-max-rate"
          data-testid="max_rate_input"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Ej. 35"
          value={maxRateInput}
          onChange={(e) => setMaxRateInput(e.target.value)}
          maxLength={MAX_RATE_INPUT_LENGTH}
          aria-invalid={maxRateParse.status === "invalid"}
          aria-describedby={
            maxRateParse.status === "invalid" ? "mentor-max-rate-error" : undefined
          }
        />
        {maxRateParse.status === "invalid" && (
          <p
            id="mentor-max-rate-error"
            data-testid="max_rate_error"
            role="alert"
            className="mt-1.5 text-xs text-destructive"
          >
            Ingresa un monto válido en USD (un número mayor o igual a 0).
          </p>
        )}
      </div>

      {selectedSkills.length > 0 && (
        <div
          data-testid="active_filters_section"
          className="flex flex-wrap items-center gap-2 lg:hidden"
        >
          {selectedSkills.map((skill) => (
            <span
              key={skill}
              data-testid="active_filter_item"
              className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs font-medium"
            >
              <span>{formatSkillLabel(skill)}</span>
              <Button
                type="button"
                variant="ghost"
                data-testid="remove_filter_button"
                onClick={() => toggleSkill(skill)}
                aria-label={`Quitar filtro ${formatSkillLabel(skill)}`}
                className="inline-block h-auto min-h-0 whitespace-normal rounded-full p-0.5 text-xs text-muted-foreground transition-none ring-offset-0 hover:bg-transparent hover:text-foreground [&_svg]:size-3.5"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </span>
          ))}
          <Button
            type="button"
            variant="link"
            data-testid="clear_filters_button"
            onClick={clearFilters}
            className="inline-block h-auto min-h-0 whitespace-normal px-1 py-1 text-xs underline-offset-auto ring-offset-0"
          >
            Limpiar filtros
          </Button>
        </div>
      )}

      <div className="hidden lg:block space-y-6">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span data-testid="skills_label" className="text-sm font-medium">
              Filtrar por especialidad
            </span>
            {hasActiveFilters && (
              <Button
                type="button"
                variant="link"
                data-testid="clear_filters_button"
                onClick={clearFilters}
                className="inline-block h-auto min-h-0 whitespace-normal p-0 text-xs underline-offset-auto ring-offset-0"
              >
                Limpiar filtros
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {skillOptions.map((option) => {
              const isSelected = selectedSkills.includes(option.value);
              return (
                <Button
                  key={option.value}
                  type="button"
                        variant="ghost"
                  data-testid="skill_badge"
                  aria-pressed={isSelected}
                  onClick={() => toggleSkill(option.value)}
                  className="inline-block h-auto min-h-0 whitespace-normal rounded-md p-0 font-normal text-base transition-none hover:bg-transparent hover:text-inherit"
                >
                  <Badge
                    variant={isSelected ? "default" : "outline"}
                    className="cursor-pointer"
                  >
                    {option.label}
                  </Badge>
                </Button>
              );
            })}
          </div>
        </div>

        {selectedSkills.length > 0 && (
          <div data-testid="active_filters_section">
            <span className="text-sm font-medium mb-2 block">
              Filtros activos
            </span>
            <div className="space-y-2">
              {selectedSkills.map((skill) => (
                <div
                  key={skill}
                  data-testid="active_filter_item"
                  className="flex items-center justify-between p-2 rounded-md bg-muted"
                >
                  <span className="text-sm truncate">{formatSkillLabel(skill)}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    data-testid="remove_filter_button"
                    onClick={() => toggleSkill(skill)}
                    aria-label={`Quitar filtro ${formatSkillLabel(skill)}`}
                    className="inline-block h-auto min-h-0 whitespace-normal rounded-sm p-0 text-base font-normal text-muted-foreground transition-none ring-offset-0 hover:bg-transparent hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
