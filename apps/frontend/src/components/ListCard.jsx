/** Card layout shared by the list pages. */
const ListCard = ({ title, children }) => (
  <div className="mt-2">
    <div className="card form-card ms-5 me-5 mb-5 custom-bg border-color" style={{ height: "45rem" }}>
      <div className="card-header custom-bg-text text-center bg-color">
        <h2>{title}</h2>
      </div>
      <div className="card-body" style={{ overflowY: "auto" }}>
        {children}
      </div>
    </div>
  </div>
);

/** Single-field search form used above the tables. Empty search = show all. */
export const SearchForm = ({ label, placeholder, type = "text", value, onChange, onSubmit }) => (
  <div className="row">
    <div className="col">
      <form
        className="row g-3 align-items-center"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="col-auto">
          <label>
            <b>{label}</b>
          </label>
          <input
            type={type}
            className="form-control"
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            value={value}
          />
        </div>
        <div className="col-auto">
          <button type="submit" className="btn bg-color custom-bg-text btn-lg">
            Search
          </button>
        </div>
      </form>
    </div>
  </div>
);

/** Row shown when a table has nothing to display. */
export const EmptyRow = ({ colSpan, loading, text = "No records found." }) => (
  <tr>
    <td colSpan={colSpan}>{loading ? "Loading..." : text}</td>
  </tr>
);

export default ListCard;
