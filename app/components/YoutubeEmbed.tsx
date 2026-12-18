interface YouTubeEmbedProps {
  videoId: string;
  title?: string;
  portrait?: boolean;
}

export default function YouTubeEmbed({ videoId, title, portrait = false }: YouTubeEmbedProps) {
  const layout = portrait ? 'mx-auto aspect-[9/16] max-w-sm' : 'aspect-video';
  return (
    <div className={`not-prose my-6 w-full border-4 border-black bg-black ${layout}`}>
      <iframe
        title={title ?? `YouTube video ${videoId}`}
        src={`https://www.youtube.com/embed/${videoId}`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        className="h-full w-full"
      />
    </div>
  );
}
