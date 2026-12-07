create table shifts (
    id bigserial primary key,
    name varchar(80) not null,
    start_time time not null,
    end_time time not null,
    active boolean not null default true
);

create table app_users (
    id bigserial primary key,
    email varchar(160) not null unique,
    name varchar(120) not null,
    role varchar(20) not null,
    shift_id bigint references shifts (id),
    active boolean not null default true,
    created_at timestamptz not null default now()
);

create table room_types (
    id bigserial primary key,
    name varchar(80) not null,
    billing_mode varchar(10) not null,
    price numeric(10, 2) not null,
    included_hours int not null,
    active boolean not null default true
);

create table rooms (
    id bigserial primary key,
    number varchar(20) not null unique,
    room_type_id bigint not null references room_types (id),
    status varchar(20) not null default 'AVAILABLE',
    active boolean not null default true
);

create table customers (
    id bigserial primary key,
    dni varchar(8) not null unique,
    full_name varchar(160) not null,
    created_at timestamptz not null default now()
);

create table blacklist (
    id bigserial primary key,
    dni varchar(8) not null,
    full_name varchar(160),
    reason varchar(500) not null,
    active boolean not null default true,
    created_by bigint references app_users (id),
    created_at timestamptz not null default now()
);
create index idx_blacklist_dni on blacklist (dni) where active;

create table products (
    id bigserial primary key,
    name varchar(120) not null,
    price numeric(10, 2) not null,
    active boolean not null default true
);

create table promotions (
    id bigserial primary key,
    name varchar(120) not null,
    description varchar(300),
    discount_type varchar(10) not null,
    discount_value numeric(10, 2) not null,
    room_type_id bigint references room_types (id),
    valid_from date,
    valid_to date,
    active boolean not null default true
);

create table settings (
    key varchar(60) primary key,
    value varchar(200) not null
);

create table stays (
    id bigserial primary key,
    room_id bigint not null references rooms (id),
    dni varchar(8) not null,
    customer_name varchar(160) not null,
    check_in timestamptz not null,
    expected_check_out timestamptz not null,
    check_out timestamptz,
    base_amount numeric(10, 2) not null,
    discount_amount numeric(10, 2) not null default 0,
    promotion_name varchar(120),
    extra_amount numeric(10, 2) not null default 0,
    products_amount numeric(10, 2) not null default 0,
    total_amount numeric(10, 2) not null default 0,
    payment_method varchar(10),
    status varchar(10) not null,
    shift_id bigint references shifts (id),
    created_by bigint references app_users (id),
    closed_by bigint references app_users (id),
    notes varchar(300),
    created_at timestamptz not null default now()
);
create index idx_stays_check_in on stays (check_in);
create index idx_stays_check_out on stays (check_out);
create index idx_stays_status on stays (status);

create table sales (
    id bigserial primary key,
    stay_id bigint references stays (id),
    shift_id bigint references shifts (id),
    created_by bigint references app_users (id),
    payment_method varchar(10),
    total numeric(10, 2) not null,
    created_at timestamptz not null default now()
);
create index idx_sales_created_at on sales (created_at);
create index idx_sales_stay on sales (stay_id);

create table sale_items (
    id bigserial primary key,
    sale_id bigint not null references sales (id) on delete cascade,
    product_id bigint references products (id),
    product_name varchar(120) not null,
    quantity int not null,
    unit_price numeric(10, 2) not null
);

insert into settings (key, value) values
    ('extra_hour_price', '10'),
    ('extra_half_hour_price', '5');

insert into shifts (name, start_time, end_time) values
    ('Mañana', '07:00', '15:00'),
    ('Tarde', '15:00', '23:00'),
    ('Noche', '23:00', '07:00');
