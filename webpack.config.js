import path from 'path';

export default (_, argv)  => ({
	entry: {
		'kqlx': [ './src/index.ts', ],
	},
	output: {
		path: path.resolve('dist'),
		filename: `[name]${argv.mode === 'production' ? '.min' : ''}.js`,
		libraryTarget: 'umd',
		library: 'KQLX',
	},
	resolve: {
		extensions: [ '.ts', '.tsx', '.js', '.json', ],
		extensionAlias: {
			'.js': [ '.ts', '.js' ],
			'.mjs': [ '.mts', '.mjs' ],
		},
	},
	module: {
		rules: [
			{
				test: /\.ts$/,
				exclude: /node_module/,
				use: [
					{ loader: 'babel-loader', },
					{ loader: 'ts-loader', },
				],
			},
			{
				test: /\.js$/,
				exclude: /node_module/,
				use: [
					{ loader: 'babel-loader', },
				],
			},
		],
	},
	devtool: argv.mode === 'production' ? undefined : 'inline-source-map',
});
