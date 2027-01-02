import { Link } from 'react-router';

/** A quiet last line on a project's page, leading to the post about it (README, "Launch a project"). */
export default function PostLink({ slug }: { slug: string }) {
  return (
    <p className="font-neo my-4 w-full text-center text-sm text-neutral-600">
      <Link to={`/blog/${slug}`} className="inline-block py-3 underline">
        Read the post about this
      </Link>
    </p>
  );
}
