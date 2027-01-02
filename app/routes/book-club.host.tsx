import BookClubPage from '~/components/book-club/book-club-page';
export { meta, headers } from './book-club';
export default function HostPage() {
  return <BookClubPage host />;
}
