type HeroMedia = { id: string; alt: string; version: number };
type GalleryProject = {
  published: {
    archived: boolean;
    consent: boolean;
    coverId: string;
    family: string;
    featured: boolean;
    title: string;
  };
  media: HeroMedia[];
};

// A saved homepage choice is not itself consent to promote customer work.
export function storefrontHeroSources(
  projects: GalleryProject[],
  content: { heroMediaId: string | null; focalX: number; focalY: number },
) {
  const approved = projects.filter(
    (project) => project.published.consent && !project.published.archived,
  );
  const preferred = approved.find((project) =>
    project.media.some((item) => item.id === content.heroMediaId),
  );
  const sources = new Map<
    string,
    {
      url: string;
      thumbnail: string;
      alt: string;
      label: string;
      position?: string;
    }
  >();
  function add(project: GalleryProject, item?: HeroMedia, position?: string) {
    if (!item || sources.has(item.id)) return;
    const url = `/api/media/${item.id}?v=${item.version}`;
    sources.set(item.id, {
      url,
      thumbnail: `${url}&thumbnail=1`,
      alt: item.alt || project.published.title || "Finished custom hat",
      label:
        project.published.family === "112"
          ? "Finished Richardson 112"
          : "Actual REC Mama Made work",
      position,
    });
  }
  if (preferred) {
    add(
      preferred,
      preferred.media.find((item) => item.id === content.heroMediaId),
      `${content.focalX}% ${content.focalY}%`,
    );
  }
  const richardsons = approved.filter((project) => project.published.family === "112");
  const ranked = [
    ...richardsons.filter((p) => p.published.featured),
    ...richardsons.filter((p) => !p.published.featured),
  ];
  for (const project of ranked) {
    add(
      project,
      project.media.find((item) => item.id === project.published.coverId),
    );
  }
  return [...sources.values()];
}
