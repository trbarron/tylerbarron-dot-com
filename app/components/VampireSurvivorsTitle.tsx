export default function VampireSurvivorsTitle({ title }: { title: string }) {
  return (
    <h1 className="m-0 flex items-center gap-3 text-3xl leading-none font-extrabold tracking-tight text-balance uppercase sm:gap-4 sm:text-5xl lg:text-4xl">
      <svg aria-hidden="true" viewBox="0 0 32 24" className="size-9 shrink-0 sm:size-12" shapeRendering="crispEdges">
        <path
          fill="currentColor"
          d="M0 3h3v3h4v2h4v3h2V6h2v2h2V6h2v5h2V8h4V6h4V3h3v10h-4v-2h-3v3h-3v3h-4v3h-2v2h-2v-3h-2v-2H9v-3H6v-3H3v2H0z"
        />
        <path fill="white" d="M14 12h1v2h-1zm3 0h1v2h-1z" />
      </svg>
      <span>{title}</span>
    </h1>
  );
}
