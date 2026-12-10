interface ArticleVideoProps {
  /** Embed URL (e.g. https://www.youtube.com/embed/<id>). */
  src: string;
  caption?: string;
  centered?: boolean;
}

/** A 16:9 embedded video in a project write-up. */
export default function ArticleVideo({ src, caption, centered = false }: ArticleVideoProps) {
  return (
    <div className={centered ? 'my-5 text-center' : 'my-5'}>
      <div
        className={
          centered
            ? 'relative mx-auto h-0 max-w-full overflow-hidden pb-[56.25%]'
            : 'relative h-0 overflow-hidden pb-[56.25%]'
        }
      >
        <iframe
          className="absolute top-0 left-0 h-full w-full"
          src={src}
          title={caption || 'Video'}
          frameBorder="0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        ></iframe>
      </div>
      {caption && <p className="mt-2.5 text-sm text-gray-600">{caption}</p>}
    </div>
  );
}
