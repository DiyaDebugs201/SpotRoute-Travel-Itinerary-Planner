import { Link } from 'react-router-dom';
import { Empty } from '../components/bits.jsx';

export default function NotFound() {
  return <div className="page"><Empty page title="This page is off the map" action={<Link className="btn" to="/">Back to start</Link>}>The address may be mistyped, or the page has moved.</Empty></div>;
}
